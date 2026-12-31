// ============================================================
// Workflow Engine Service - Manufacturing Execution System
//
// Handles:
// 1. Template CRUD (admin-managed workflow definitions)
// 2. Multi-route workflow assignment (parallel sub-processes)
// 3. Supervisor acknowledgment
// 4. Step-specific status transitions with validation
// 5. Automatic routing between work centers
// 6. Time tracking (start/end/duration per step)
// 7. Dependency checking for assembly/final steps
// 8. Quality issue handling
// 9. Work center view (department-filtered)
// ============================================================

import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  parseBarcode,
  MACHINE_REQUIRED_STEPS,
  START_STATUSES,
  STEP_VALID_STATUSES,
  TERMINAL_STATUSES,
} from '@pms/shared';
import { PrismaService } from '../prisma/prisma.service';
import { StepStatus, StepType, SubProcessStatus, ProductionRoute, MaterialType, OrderStatus } from '@prisma/client';
import { TrackingGateway } from '../tracking/tracking.gateway';
import { SettingsService } from '../settings/settings.service';
import { ProductionAccountingService } from '../accounting/production-accounting.service';
import {
  CreateWorkflowDto,
  UpdateWorkflowDto,
  AssignWorkflowDto,
  UpdateStepStatusDto,
  AcknowledgeStepDto,
  QualityIssueDto,
  AutoAssignOrderDto,
} from './workflows.dto';

// Material type → Production route mapping
const MATERIAL_TO_ROUTE: Record<string, ProductionRoute> = {
  WOOD: ProductionRoute.WOOD,
  METAL: ProductionRoute.METAL,
  UPHOLSTERY: ProductionRoute.UPHOLSTERY,
  PAINTING: ProductionRoute.PAINTING,
  ACCESSORIES: ProductionRoute.WAREHOUSE,
  WAREHOUSE: ProductionRoute.WAREHOUSE,
};

// Roles that bypass department-level filtering
const BYPASS_ROLES = ['ADMIN', 'PRODUCTION_MANAGER'];

@Injectable()
export class WorkflowsService {
  constructor(
    private prisma: PrismaService,
    private tracking: TrackingGateway,
    private settingsService: SettingsService,
    private productionAccounting: ProductionAccountingService,
  ) {}

  // ── Concurrency: application-level step lock ───────────────
  private stepLocks = new Map<string, Promise<any>>();

  private async withStepLock<T>(stepId: string, fn: () => Promise<T>): Promise<T> {
    while (this.stepLocks.has(stepId)) {
      await this.stepLocks.get(stepId);
    }
    let resolveLock: () => void;
    const lockPromise = new Promise<void>(r => { resolveLock = r; });
    this.stepLocks.set(stepId, lockPromise);
    try {
      return await fn();
    } finally {
      this.stepLocks.delete(stepId);
      resolveLock!();
    }
  }

  // ── ON_HOLD propagation: pause/resume active steps ─────────

  async pauseStepsForOrder(orderId: string, tenantId: string) {
    const steps = await this.prisma.itemWorkflowStep.findMany({
      where: {
        item: { orderId, tenantId, isMerged: false },
        status: { in: [StepStatus.WAIT_TO_PROCESS, StepStatus.ACKNOWLEDGED, StepStatus.IN_PROGRESS] },
      },
    });
    for (const step of steps) {
      await this.prisma.itemWorkflowStep.update({
        where: { id: step.id },
        data: {
          status: StepStatus.DELAYED,
          customStatus: `PAUSED_FROM_${step.status}`,
        },
      });
      await this.prisma.stepStatusHistory.create({
        data: {
          stepId: step.id,
          status: StepStatus.DELAYED,
          customStatus: 'ORDER_ON_HOLD',
          notes: `Paused from ${step.status} due to order hold`,
        },
      });
    }
  }

  async resumeStepsForOrder(orderId: string, tenantId: string) {
    const steps = await this.prisma.itemWorkflowStep.findMany({
      where: {
        item: { orderId, tenantId, isMerged: false },
        status: StepStatus.DELAYED,
        customStatus: { startsWith: 'PAUSED_FROM_' },
      },
    });
    for (const step of steps) {
      const previousStatus = step.customStatus!.replace('PAUSED_FROM_', '') as StepStatus;
      await this.prisma.itemWorkflowStep.update({
        where: { id: step.id },
        data: { status: previousStatus, customStatus: null },
      });
      await this.prisma.stepStatusHistory.create({
        data: {
          stepId: step.id,
          status: previousStatus,
          customStatus: 'ORDER_RESUMED',
          notes: `Resumed to ${previousStatus} after order hold lifted`,
        },
      });
    }
  }

  private async shouldRequireAcknowledgement(
    tenantId: string,
    route?: ProductionRoute | string | null,
    isFirstVisibleStep = false,
    workflowStepId?: string,
  ): Promise<boolean> {
    const settings = await this.settingsService.getForTenant(tenantId);
    const ack = settings.operations.acknowledgements;

    if (isFirstVisibleStep) {
      return ack.firstStepRequired;
    }

    if (workflowStepId) {
      // Fetch department type to distinguish between WOOD_PANELS and others (CARPENTRY, METAL, etc.)
      const stepDef = await this.prisma.workflowStep.findUnique({
        where: { id: workflowStepId },
        select: {
          workflow: { select: { name: true } },
          department: { select: { type: true } },
        },
      });

      if (stepDef) {
        // [RULE] Wood Panels: Always require acknowledgment before each step
        if (stepDef.department?.type === 'WOOD_PANELS') {
          return true;
        }

        // [RULE] Other sections (Carpentry, Metal, Painting, etc.): Only first step requires ACK
        // We already handled isFirstVisibleStep above, so intermediate steps return false here.
        return false;
      }
    }

    // Fallback to legacy settings if step info is missing
    if (route === ProductionRoute.WOOD) {
      return ack.woodRouteRequiresEveryStep;
    }
    return !ack.nonWoodIntermediateAutoAcknowledge;
  }

  private async buildReadyStepData(
    tenantId: string,
    route?: ProductionRoute | string | null,
    isFirstVisibleStep = false,
    workflowStepId?: string,
  ) {
    if (await this.shouldRequireAcknowledgement(tenantId, route, isFirstVisibleStep, workflowStepId)) {
      return { status: StepStatus.WAIT_TO_PROCESS };
    }

    return {
      status: StepStatus.ACKNOWLEDGED,
      acknowledgedAt: new Date(),
      acknowledgedById: null,
    };
  }

  private async reopenPreviousStepForRework(step: any, reason: string, userId?: string) {
    if (!step.subProcessId) {
      throw new BadRequestException('This step cannot be sent to rework because it has no subprocess.');
    }

    const previousStep = await this.prisma.itemWorkflowStep.findFirst({
      where: {
        subProcessId: step.subProcessId,
        sequenceOrder: { lt: step.sequenceOrder },
        status: StepStatus.COMPLETED,
      },
      orderBy: { sequenceOrder: 'desc' },
      include: {
        workflowStep: { select: { name: true, departmentId: true } },
      },
    });

    if (!previousStep) {
      throw new BadRequestException('No completed previous step is available to reopen for rework.');
    }

    const readyData = await this.buildReadyStepData(
      step.item.tenantId,
      step.subProcess?.route,
      false,
      previousStep.workflowStepId,
    );

    const reopenedStep = await this.prisma.itemWorkflowStep.update({
      where: { id: previousStep.id },
      data: {
        ...readyData,
        customStatus: null,
        startTime: null,
        endTime: null,
        actualDurationMinutes: null,
        operatorId: null,
      },
      include: {
        workflowStep: { include: { department: true, machine: true } },
        operator: { select: { id: true, name: true, email: true } },
        assignedMachine: true,
      },
    });

    await this.prisma.stepStatusHistory.create({
      data: {
        stepId: previousStep.id,
        status: reopenedStep.status,
        customStatus: 'REWORK_REOPENED',
        notes: reason,
        createdById: userId || null,
      },
    });

    await this.prisma.item.update({
      where: { id: step.itemId },
      data: { currentStepId: previousStep.id },
    });

    await this.prisma.itemSubProcess.update({
      where: { id: step.subProcessId },
      data: {
        status: SubProcessStatus.IN_PROGRESS,
        completedAt: null,
      },
    });

    if (previousStep.workflowStep?.departmentId) {
      const alert = await this.prisma.alert.create({
        data: {
          tenantId: step.item.tenantId,
          type: 'QUALITY_ISSUE' as any,
          severity: 'WARNING',
          title: `Rework Required: ${step.item.productName}`,
          message: `${step.workflowStep.name} sent work back to ${previousStep.workflowStep.name}. ${reason}`,
          itemId: step.itemId,
          orderId: step.item.orderId,
          departmentId: previousStep.workflowStep.departmentId,
        },
      });

      this.tracking.emitNewAlert({
        tenantId: step.item.tenantId,
        alertId: alert.id,
        departmentId: previousStep.workflowStep.departmentId,
        type: alert.type,
        title: alert.title,
        message: alert.message,
        itemId: step.itemId,
        orderId: step.item.orderId,
      });
    }

    return reopenedStep;
  }

  private canBypassDeptFilter(user: any): boolean {
    if (!user) return true;
    return BYPASS_ROLES.includes(user.role) || !user.departmentId;
  }

  private getAdminTerminalStatus(stepType: StepType): string {
    if (stepType === StepType.RAW_MATERIAL_ISSUE || stepType === StepType.ACCESSORIES_ISSUE) {
      return 'ISSUED';
    }
    if (stepType === StepType.FIRST_QC || stepType === StepType.QUALITY_CONTROL) {
      return 'QUALITY_APPROVED';
    }
    if (stepType === StepType.FINAL_QA_PACKING || stepType === StepType.PACKAGING) {
      return 'DELIVERED';
    }
    return 'FINISHED';
  }

  private presentTemplate(template: any) {
    return {
      ...template,
      description: template.description ?? null,
      familyId: template.familyId || template.id,
      version: template.version || 1,
      isArchived: !!template.isArchived,
      previousVersionId: template.previousVersionId || null,
    };
  }

  private async getTemplateRecord(id: string, tenantId: string) {
    const wf = await this.prisma.workflow.findFirst({
      where: { id, tenantId, isTemplate: true },
      include: {
        steps: {
          include: { department: true, machine: true },
          orderBy: { sequenceOrder: 'asc' },
        },
      },
    });
    if (!wf) throw new NotFoundException('Workflow template not found');
    return wf;
  }

  // -- Template CRUD -----------------------------------------

  async createTemplate(dto: CreateWorkflowDto, tenantId: string) {
    const orders = dto.steps.map((s) => s.sequenceOrder).sort((a, b) => a - b);
    const uniqueOrders = new Set(orders);
    if (uniqueOrders.size !== orders.length) {
      throw new BadRequestException('Step sequence orders must be unique');
    }

    const created = await this.prisma.workflow.create({
      data: {
        tenantId,
        familyId: randomUUID(),
        version: 1,
        previousVersionId: null,
        name: dto.name,
        description: dto.description,
        isTemplate: true,
        isArchived: false,
        materialType: dto.materialType,
        route: dto.route,
        steps: {
          create: dto.steps.map((step) => ({
            name: step.name,
            nameAr: step.nameAr || '',
            nameHi: step.nameHi || '',
            stepType: step.stepType ?? StepType.QUALITY_CONTROL,
            department: { connect: { id: step.departmentId } },
            ...(step.machineId && { machine: { connect: { id: step.machineId } } }),
            sequenceOrder: step.sequenceOrder,
            estimatedDurationMinutes: step.estimatedDurationMinutes,
            validStatuses: step.validStatuses ? step.validStatuses : null,
          } as any)),
        },
      },
      include: {
        steps: {
          include: { department: true, machine: true },
          orderBy: { sequenceOrder: 'asc' },
        },
      },
    });

    return this.presentTemplate(created);
  }

  async getTemplates(tenantId: string) {
    const templates = await this.prisma.workflow.findMany({
      where: { tenantId, isTemplate: true, isArchived: false },
      include: {
        steps: {
          include: { department: true, machine: true },
          orderBy: { sequenceOrder: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    });

    return templates.map((template) => this.presentTemplate(template));
  }

  async getTemplate(id: string, tenantId: string) {
    const wf = await this.getTemplateRecord(id, tenantId);
    return this.presentTemplate(wf);
  }

  async getTemplateVersions(id: string, tenantId: string) {
    const current = await this.getTemplateRecord(id, tenantId);
    const familyId = current.familyId || current.id;

    const allTemplates = await this.prisma.workflow.findMany({
      where: { tenantId, isTemplate: true, familyId },
      include: {
        steps: {
          include: { department: true, machine: true },
          orderBy: { sequenceOrder: 'asc' },
        },
      },
    });

    return allTemplates.map((template) => this.presentTemplate(template)).sort((a, b) => b.version - a.version);
  }

  async updateTemplate(id: string, dto: UpdateWorkflowDto, tenantId: string) {
    const current = await this.getTemplateRecord(id, tenantId);
    const currentPresented = this.presentTemplate(current);
    const nextSteps = dto.steps ?? current.steps.map((step: any) => ({
      name: step.name,
      nameAr: step.nameAr || '',
      nameHi: step.nameHi || '',
      stepType: step.stepType ?? StepType.QUALITY_CONTROL,
      departmentId: step.departmentId,
      machineId: step.machineId || undefined,
      sequenceOrder: step.sequenceOrder,
      estimatedDurationMinutes: step.estimatedDurationMinutes,
      validStatuses: step.validStatuses ? step.validStatuses : null,
    }));

    const orders = nextSteps.map((s: any) => s.sequenceOrder).sort((a: number, b: number) => a - b);
    const uniqueOrders = new Set(orders);
    if (uniqueOrders.size !== orders.length) {
      throw new BadRequestException('Step sequence orders must be unique');
    }

    await this.prisma.workflow.update({
      where: { id: current.id },
      data: {
        isArchived: true,
      },
    });

    const created = await this.prisma.workflow.create({
      data: {
        tenantId,
        familyId: currentPresented.familyId,
        version: currentPresented.version + 1,
        previousVersionId: current.id,
        name: dto.name ?? current.name,
        description: dto.description ?? currentPresented.description ?? undefined,
        isTemplate: true,
        isArchived: false,
        materialType: dto.materialType ?? current.materialType,
        route: dto.route ?? current.route,
        steps: {
          create: nextSteps.map((step: any) => ({
            name: step.name,
            nameAr: step.nameAr || '',
            nameHi: step.nameHi || '',
            stepType: step.stepType ?? StepType.QUALITY_CONTROL,
            departmentId: step.departmentId,
            machineId: step.machineId || null,
            sequenceOrder: step.sequenceOrder,
            estimatedDurationMinutes: step.estimatedDurationMinutes,
            validStatuses: step.validStatuses ? step.validStatuses : null,
          })),
        },
      },
      include: {
        steps: {
          include: { department: true, machine: true },
          orderBy: { sequenceOrder: 'asc' },
        },
      },
    });

    return this.presentTemplate(created);
  }

  async deleteTemplate(id: string, tenantId: string) {
    const template = await this.getTemplateRecord(id, tenantId);
    
    // Soft delete all versions of this template family
    // This safely unlists the template without breaking FK constraints for production history
    await this.prisma.workflow.updateMany({
      where: { tenantId, isTemplate: true, familyId: template.familyId },
      data: { isArchived: true },
    });

    return { message: 'Workflow template softly deleted and archived' };
  }

  // -- Multi-Route Workflow Assignment -----------------------

  /**
   * Assign workflow(s) to an item. For single-material items, assigns
   * one sub-process with the matching route template. For MIXED items,
   * creates parallel sub-processes for each required route.
   */
  async assignToItem(dto: AssignWorkflowDto, tenantId: string, userId: string = 'system') {
    const { itemId } = dto;

    const item = await this.prisma.item.findFirst({
      where: { id: itemId },
      include: { subProcesses: true },
    });
    if (!item) throw new NotFoundException('Item not found');

    if (item.subProcesses.length > 0) {
      if (!dto.forceReset) {
        throw new ConflictException('Item already has workflows assigned. Use forceReset to overwrite.');
      }
      // Important #5: Guard against force-reset on items with active workers
      const activeSteps = await this.prisma.itemWorkflowStep.findMany({
        where: { itemId, status: StepStatus.IN_PROGRESS },
        include: { workflowStep: { select: { name: true } } },
      });
      if (activeSteps.length > 0) {
        const stepNames = activeSteps.map(s => s.workflowStep?.name || 'Unknown').join(', ');
        throw new BadRequestException(
          `Cannot reset workflows: ${activeSteps.length} step(s) are currently IN_PROGRESS (${stepNames}). ` +
          `Complete or hold them before reassigning.`
        );
      }
      await this.removeWorkflowsFromItem(itemId, tenantId);
    }

    // Determine routes
    let routes: ProductionRoute[];
    if (item.material === 'MIXED') {
      routes = (item.requiredRoutes as string[])?.map(r => r as ProductionRoute)
        || [ProductionRoute.WOOD];
    } else {
      routes = [MATERIAL_TO_ROUTE[item.material] || ProductionRoute.WOOD];
    }

    // Explicit Multi-Route Map Selection
    if (dto.routeAssignments && dto.routeAssignments.length > 0) {
      const createdSubProcesses: any[] = [];
      for (let i = 0; i < dto.routeAssignments.length; i++) {
        const assignment = dto.routeAssignments[i];
        const template = await this.getTemplate(assignment.workflowId, tenantId);
        const subProcess = await this.createSubProcessFromTemplate(item.id, template, tenantId, assignment.route);
        createdSubProcesses.push({ index: i, subProcess, assignment });
      }

      // -- Process Explicit Dependencies --
      for (const map of createdSubProcesses) {
        if (map.assignment.dependsOnIndex !== undefined && map.assignment.dependsOnIndex !== null) {
          const parentMap = createdSubProcesses.find(p => p.index === map.assignment.dependsOnIndex);
          if (parentMap && parentMap.index !== map.index) {
            // Find the very first step of the dependent chain
            const firstStep = await this.prisma.itemWorkflowStep.findFirst({
              where: { subProcessId: map.subProcess.id },
              orderBy: { sequenceOrder: 'asc' },
            });
            if (firstStep) {
              await this.prisma.stepDependency.create({
                data: {
                  stepId: firstStep.id,
                  dependsOnSubProcessId: parentMap.subProcess.id,
                },
              });
              // Downgrade it from WAIT_TO_PROCESS down to PENDING because it is locked
              await this.prisma.itemWorkflowStep.update({
                where: { id: firstStep.id },
                data: { status: 'PENDING' },
              });
            }
          }
        }
      }
    }
    // If specific single workflowId is provided, use it for single-route
    else if (dto.workflowId) {
      const template = await this.getTemplate(dto.workflowId, tenantId);
      await this.createSubProcessFromTemplate(item.id, template, tenantId);
    } else {
      // Auto-assign: find best template for each route (3-tier fallback)
      for (const route of routes) {
        // 1st: match by route field
        let template: any = await this.prisma.workflow.findFirst({
          where: { tenantId, route },
          include: { steps: { orderBy: { sequenceOrder: 'asc' } } },
        });

        // 2nd: fallback to materialType
        if (!template) {
          template = await this.prisma.workflow.findFirst({
            where: { tenantId, materialType: route as any },
            include: { steps: { orderBy: { sequenceOrder: 'asc' } } },
          });
        }

        // 3rd: fallback to name containing the route (e.g. "Standard Wood Production")
        if (!template) {
          template = await this.prisma.workflow.findFirst({
            where: {
              tenantId,
              name: { contains: route.toString(), mode: 'insensitive' as any },
            },
            include: { steps: { orderBy: { sequenceOrder: 'asc' } } },
          });
        }

        if (!template) {
          throw new NotFoundException(
            `No workflow template found for route "${route}". ` +
            `Create one in Workflows page with route="${route}" or materialType="${route}".`
          );
        }
        await this.createSubProcessFromTemplate(item.id, template, tenantId, undefined, item.quantity);
      }
    }

    // If item has multiple routes, create dependencies for assembly/final steps
    if (routes.length > 1) {
      await this.createCrossRouteDependencies(item.id);
    }

    // Set order to IN_PROGRESS if it was CONFIRMED
    const order = await this.prisma.productionOrder.findFirst({
      where: { id: item.orderId },
    });
    if (order && order.status === 'CONFIRMED') {
      await this.prisma.productionOrder.update({
        where: { id: order.id },
        data: { status: 'IN_PROGRESS' },
      });
    }

    // -- Create targeted alerts for supervisors (Skip if DRAFT) -----------------
    if (order?.status !== 'DRAFT') {
      const specs = [
        item.material,
        `Qty: ${item.quantity}`,
        item.length ? (item.height ? `${item.length}x${item.width}x${item.height}x${item.thickness}mm` : `${item.length}x${item.width}x${item.thickness}mm`) : null,
        item.color || null,
      ].filter(Boolean).join(' - ');

      const activeFirstSteps = await this.prisma.itemWorkflowStep.findMany({
        where: { itemId: item.id, status: 'WAIT_TO_PROCESS' },
        include: { workflowStep: { select: { departmentId: true, name: true } } }
      });

      for (const step of activeFirstSteps) {
        if (!step.workflowStep?.departmentId) continue;

        const alert = await this.prisma.alert.create({
          data: {
            tenantId,
            type: 'WORKFLOW_ASSIGNED' as any,
            severity: 'INFO',
            title: `New part routed to ${step.workflowStep.name}: "${item.productName}"`,
            message: `Order #${order?.orderNumber || '-'} - ${specs}. Initial process requires acknowledgment.`,
            orderId: item.orderId,
            itemId: item.id,
            departmentId: step.workflowStep.departmentId,
          },
        });

        // Real-time push
        await this.tracking.emitNewAlert({
          tenantId: item.tenantId,
          alertId: alert.id,
          type: 'WORKFLOW_ASSIGNED',
          title: alert.title,
          message: alert.message,
          orderId: item.orderId || undefined,
          itemId: item.id,
          departmentId: alert.departmentId || undefined,
        });
      }
    }

    // Nice #13: Audit log for workflow assignment
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: userId !== 'system' ? userId : undefined,
        action: 'STATUS_CHANGE' as any,
        entity: 'WORKFLOW_ASSIGNMENT',
        entityId: itemId,
        orderId: item.orderId,
        newValue: {
          workflowId: dto.workflowId || null,
          routeAssignments: dto.routeAssignments || null,
          forceReset: dto.forceReset || false,
        } as any,
      },
    });

    return this.getItemProgress(itemId);
  }

  private async createSubProcessFromTemplate(
    itemId: string,
    template: any,
    tenantId: string,
    overrideRoute?: string,
    itemQty: number = 1,
  ) {
    const route = overrideRoute || template.route || ProductionRoute.WOOD;

    const subProcess = await this.prisma.itemSubProcess.create({
      data: {
        itemId,
        name: template.name,
        route,
        status: SubProcessStatus.PENDING,
      },
    });

    if (template.steps.length === 0) {
      throw new BadRequestException(`Workflow template "${template.name}" has no steps`);
    }

    // Clone steps into ItemWorkflowSteps
    for (const step of template.steps) {
      await this.prisma.itemWorkflowStep.create({
        data: {
          itemId,
          subProcessId: subProcess.id,
          workflowStepId: step.id,
          stepType: step.stepType ?? StepType.QUALITY_CONTROL,
          status: StepStatus.PENDING,
          sequenceOrder: step.sequenceOrder,
          totalQty: itemQty,
          completedQty: 0,
        },
      });
    }

    // The first visible task in every sub-process still requires acknowledgment.
    const firstStep = await this.prisma.itemWorkflowStep.findFirst({
      where: { subProcessId: subProcess.id },
      orderBy: { sequenceOrder: 'asc' },
    });
    if (firstStep) {
      await this.prisma.itemWorkflowStep.update({
        where: { id: firstStep.id },
        data: await this.buildReadyStepData(tenantId, route, true, firstStep.workflowStepId),
      });
      // Set as current step
      await this.prisma.item.update({
        where: { id: itemId },
        data: { currentStepId: firstStep.id },
      });
    }

    return subProcess;
  }

  /**
   * For multi-route items: the last sequential steps (Assembly, Final QA)
   * depend on ALL other sub-processes being completed.
   */
  private async createCrossRouteDependencies(itemId: string) {
    const subProcesses = await this.prisma.itemSubProcess.findMany({
      where: { itemId },
      include: {
        steps: {
          include: { workflowStep: true },
          orderBy: { sequenceOrder: 'asc' },
        },
      },
    });

    // Find assembly/final steps across all sub-processes
    for (const sp of subProcesses) {
      for (const step of sp.steps) {
        if (step.stepType === StepType.ASSEMBLY || step.stepType === StepType.FINAL_QA_PACKING) {
          // This step depends on ALL OTHER sub-processes
          for (const otherSp of subProcesses) {
            if (otherSp.id !== sp.id) {
              await this.prisma.stepDependency.create({
                data: {
                  stepId: step.id,
                  dependsOnSubProcessId: otherSp.id,
                },
              });
            }
          }
        }
      }
    }
  }

  /**
   * Remove all workflow assignments and history from an item.
   * CAUTION: This cleanly wipes out all progress and resets the item.
   */
  async removeWorkflowsFromItem(itemId: string, tenantId: string) {
    const item = await this.prisma.item.findFirst({
      where: { id: itemId, tenantId },
      include: { subProcesses: { include: { steps: true } } },
    });
    if (!item) throw new NotFoundException('Item not found');

    if (item.subProcesses.length === 0) return { message: 'No workflows to remove' };

    const stepIds = item.subProcesses.flatMap(sp => sp.steps.map(s => s.id));

    // Delete related records
    if (stepIds.length > 0) {
      await this.prisma.stepStatusHistory.deleteMany({ where: { stepId: { in: stepIds } } });
      await this.prisma.stepDependency.deleteMany({
        where: {
          OR: [
            { stepId: { in: stepIds } },
            { dependsOnSubProcessId: { in: item.subProcesses.map(sp => sp.id) } },
          ],
        },
      });
      await this.prisma.alert.deleteMany({ where: { itemId: item.id, type: 'WORKFLOW_ASSIGNED' as any } });
    }

    // Reset current step
    await this.prisma.item.update({
      where: { id: itemId },
      data: { currentStepId: null },
    });

    // Delete workflow architecture
    await this.prisma.itemWorkflowStep.deleteMany({ where: { itemId: item.id } });
    await this.prisma.itemSubProcess.deleteMany({ where: { itemId: item.id } });

    // Mark order status back to CONFIRMED if this was the last item with workflow? 
    // Usually manual reset implies we don't automatically downgrade the whole order, but setting to CONFIRMED is safer.
    // However we'll let the user manage the order status themselves, or it remains IN_PROGRESS safely.

    return { message: 'Workflows removed successfully' };
  }

  /**
   * Bulk auto-assign workflows to all items in an order.
   */
  async autoAssignToOrder(orderId: string, tenantId: string) {
    // Important #7: Validate order status before auto-assigning
    const order = await this.prisma.productionOrder.findFirst({
      where: { id: orderId, tenantId },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status === 'DRAFT') {
      throw new BadRequestException(
        'Cannot auto-assign workflows to a DRAFT order. Confirm the order first.',
      );
    }
    if (order.status === 'CANCELLED' || order.status === 'COMPLETED') {
      throw new BadRequestException(
        `Cannot assign workflows to a ${order.status} order.`,
      );
    }

    const items = await this.prisma.item.findMany({
      where: { orderId },
      include: { subProcesses: true },
    });

    const results = [];
    for (const item of items) {
      if (item.subProcesses.length === 0) {
        try {
          const result = await this.assignToItem({ itemId: item.id }, tenantId);
          results.push({ itemId: item.id, status: 'assigned', result });
        } catch (error: any) {
          results.push({ itemId: item.id, status: 'error', message: error.message });
        }
      } else {
        results.push({ itemId: item.id, status: 'skipped', message: 'Already has workflow' });
      }
    }

    return results;
  }

  // -- Supervisor Acknowledgment -----------------------------

  /**
   * Supervisor acknowledges receipt of an item at their work center.
   * Step must be in WAIT_TO_PROCESS status.
   */
  async acknowledgeStep(stepId: string, userId: string, user?: any) {
    const step = await this.prisma.itemWorkflowStep.findUnique({
      where: { id: stepId },
      include: {
        item: true,
        workflowStep: { include: { department: true } },
      },
    });

    if (!step) throw new NotFoundException('Step not found');

    // -- DEPARTMENT ACCESS CHECK --
    if (user && !this.canBypassDeptFilter(user)) {
      if (step.workflowStep.departmentId !== user.departmentId) {
        throw new ForbiddenException('You can only acknowledge steps in your own department');
      }
    }

    if (step.status !== StepStatus.WAIT_TO_PROCESS) {
      throw new BadRequestException(
        `Cannot acknowledge step in status: ${step.status}. Must be WAIT_TO_PROCESS.`,
      );
    }

    const updated = await this.prisma.itemWorkflowStep.update({
      where: { id: stepId },
      data: {
        status: StepStatus.ACKNOWLEDGED,
        acknowledgedAt: new Date(),
        acknowledgedById: userId,
      },
      include: {
        workflowStep: { include: { department: true, machine: true } },
        acknowledgedBy: { select: { id: true, name: true } },
      },
    });

    // Update sub-process status
    if (step.subProcessId) {
      const sp = await this.prisma.itemSubProcess.findUnique({
        where: { id: step.subProcessId },
      });
      if (sp && sp.status === SubProcessStatus.PENDING) {
        await this.prisma.itemSubProcess.update({
          where: { id: sp.id },
          data: { status: SubProcessStatus.IN_PROGRESS, startedAt: new Date() },
        });
      }
    }

    // Auto-resolve WORKFLOW_ASSIGNED alerts for this item
    await this.prisma.alert.updateMany({
      where: {
        itemId: step.itemId,
        type: 'WORKFLOW_ASSIGNED' as any,
        isRead: false,
      },
      data: { isRead: true },
    });

    // Emit real-time event
    this.tracking.emitStepUpdate({
      tenantId: step.item.tenantId,
      type: 'acknowledged',
      stepId: step.id,
      itemId: step.itemId,
      departmentId: step.workflowStep.departmentId,
      stepName: step.workflowStep.name,
      productName: step.item.productName,
    });

    return updated;
  }

  /**
   * Admin-only temporary bulk action:
   * complete target step + all previous steps in the same flow scope.
   */
  async adminFastForwardToStep(stepId: string, userId: string, user?: any) {
    // Authorization is handled solely by the @Permissions guard in the controller.


    const target = await this.prisma.itemWorkflowStep.findUnique({
      where: { id: stepId },
      include: {
        item: true,
        subProcess: true,
        workflowStep: { include: { department: true } },
      },
    });
    if (!target) throw new NotFoundException('Step not found');

    const scopeWhere: any = target.subProcessId
      ? { subProcessId: target.subProcessId, sequenceOrder: { lte: target.sequenceOrder } }
      : { itemId: target.itemId, subProcessId: null, sequenceOrder: { lte: target.sequenceOrder } };

    const scopedSteps = await this.prisma.itemWorkflowStep.findMany({
      where: scopeWhere,
      include: {
        item: true,
        subProcess: true,
        workflowStep: { include: { department: true } },
      },
      orderBy: { sequenceOrder: 'asc' },
    });

    let completedCount = 0;
    const completedSteps: any[] = [];

    for (const st of scopedSteps) {
      if (st.status === StepStatus.COMPLETED || st.status === StepStatus.SKIPPED) continue;

      const updated = await this.withStepLock(st.id, async () => {
        const current = await this.prisma.itemWorkflowStep.findUnique({
          where: { id: st.id },
          include: {
            item: true,
            subProcess: true,
            workflowStep: { include: { department: true } },
          },
        });
        if (!current) throw new NotFoundException('Step not found');
        if (current.status === StepStatus.COMPLETED || current.status === StepStatus.SKIPPED) {
          return null;
        }

        const now = new Date();
        const endTime = now;
        const startTime = current.startTime || now;
        const durationMinutes = Math.max(
          0,
          Math.round((endTime.getTime() - new Date(startTime).getTime()) / 60000),
        );

        const forced = await this.prisma.itemWorkflowStep.update({
          where: { id: current.id },
          data: {
            status: StepStatus.COMPLETED,
            customStatus: this.getAdminTerminalStatus(current.stepType),
            acknowledgedAt: current.acknowledgedAt || now,
            acknowledgedById: current.acknowledgedById || userId || null,
            startTime,
            endTime,
            actualDurationMinutes: durationMinutes,
            completedQty: current.totalQty || current.completedQty,
          },
          include: {
            item: true,
            subProcess: true,
            workflowStep: { include: { department: true } },
          },
        });

        await this.prisma.stepStatusHistory.create({
          data: {
            stepId: forced.id,
            status: StepStatus.COMPLETED,
            customStatus: forced.customStatus,
            notes: 'Admin fast-forward from tracking board',
            createdById: userId || null,
          },
        });

        return forced;
      });

      if (updated) {
        completedCount += 1;
        completedSteps.push(updated);
      }
    }

    // Emit tracking events for every completed step
    for (const done of completedSteps) {
      this.tracking.emitStepCompleted({
        tenantId: done.item.tenantId,
        stepId: done.id,
        itemId: done.itemId,
        departmentId: done.workflowStep.departmentId,
        productName: done.item.productName,
        stepName: done.workflowStep.name,
      });
    }

    // Only route to the NEXT step from the target (last) completed step.
    // Previously this was called for every intermediate step, which caused
    // all of them to activate the step after them into WAIT_TO_PROCESS (orange).
    const lastCompleted = completedSteps[completedSteps.length - 1];
    if (lastCompleted) {
      await this.autoRouteToNext(lastCompleted);
    }

    return {
      message: 'Admin fast-forward completed',
      stepId: target.id,
      completedCount,
    };
  }

  // -- Step Status Update (Step-Specific) --------------------

  /**
   * Update the custom status of a step. Validates against step-type-specific
   * valid statuses. Handles time tracking and auto-routing.
   * Wrapped in a per-step lock to prevent race conditions on concurrent updates.
   */
  async updateStepStatus(dto: UpdateStepStatusDto, userId?: string, user?: any) {
    return this.withStepLock(dto.stepId!, () => this._updateStepStatusLocked(dto, userId, user));
  }

  private async _updateStepStatusLocked(dto: UpdateStepStatusDto, userId?: string, user?: any) {
    const step = await this.prisma.itemWorkflowStep.findUnique({
      where: { id: dto.stepId },
      include: {
        item: true,
        subProcess: true,
        workflowStep: { include: { department: true, machine: true } },
        dependencies: { include: { dependsOnSubProcess: true } },
      },
    });

    if (!step) throw new NotFoundException('Step not found');

    // -- DEPARTMENT ACCESS CHECK: only allow updating steps in user's department --
    if (user && !this.canBypassDeptFilter(user)) {
      if (step.workflowStep.departmentId !== user.departmentId) {
        throw new ForbiddenException('You can only update steps in your own department');
      }
    }

    // -- REVERT TO ACKNOWLEDGED (Nice #11) --
    if (dto.customStatus === 'REVERT_TO_ACKNOWLEDGED') {
      if (step.status !== StepStatus.IN_PROGRESS) {
        throw new BadRequestException('Can only revert steps that are IN_PROGRESS.');
      }
      const reverted = await this.prisma.itemWorkflowStep.update({
        where: { id: dto.stepId },
        data: {
          status: StepStatus.ACKNOWLEDGED,
          customStatus: null,
          startTime: null,
          operatorId: null,
        },
        include: {
          workflowStep: { include: { department: true, machine: true } },
          operator: { select: { id: true, name: true, email: true } },
          assignedMachine: true,
        },
      });
      await this.prisma.stepStatusHistory.create({
        data: {
          stepId: step.id,
          status: StepStatus.ACKNOWLEDGED,
          customStatus: 'REVERTED',
          notes: dto.notes || 'Step start reverted',
          createdById: userId || null,
        },
      });
      return reverted;
    }

    // Step must be acknowledged first (unless it's the very first status set)
    if (step.status !== StepStatus.ACKNOWLEDGED && step.status !== StepStatus.IN_PROGRESS
      && step.status !== StepStatus.QUEUED && step.status !== StepStatus.DELAYED) {
      throw new BadRequestException(
        `Cannot update status of step in state: ${step.status}. Step must be ACKNOWLEDGED, IN_PROGRESS, or DELAYED.`,
      );
    }

    // Check dependencies (for assembly/final steps)
    if (step.dependencies && step.dependencies.length > 0) {
      const unmetDeps = step.dependencies.filter(
        (dep) => dep.dependsOnSubProcess.status !== SubProcessStatus.COMPLETED,
      );
      if (unmetDeps.length > 0) {
        throw new BadRequestException(
          `Cannot proceed: waiting for ${unmetDeps.length} dependent sub-process(es) to complete.`,
        );
      }
    }

    // Validate custom status
    const isExceptionStatus = ['HOLD', 'ON_HOLD', 'REWORK_REQUIRED', 'REJECTED'].includes(dto.customStatus);
    const validStatuses = STEP_VALID_STATUSES[step.stepType as StepType] || [];
    if (!validStatuses.includes(dto.customStatus) && !isExceptionStatus) {
      throw new BadRequestException(
        `Invalid status "${dto.customStatus}" for step type ${step.stepType}. Valid: ${validStatuses.join(', ')}`,
      );
    }

    // Machine-dependent steps: require machine assignment before starting
    if ((MACHINE_REQUIRED_STEPS as string[]).includes(step.stepType)
        && START_STATUSES.includes(dto.customStatus)
        && !dto.machineId && !step.assignedMachineId) {
      // Check if there are any machines available in this department first
      const machineCount = await this.prisma.machine.count({
        where: { departmentId: step.workflowStep.departmentId }
      });
      if (machineCount > 0) {
        throw new BadRequestException(
          `${step.workflowStep?.name || step.stepType} step requires a machine assignment before starting. Please select a machine.`,
        );
      }
    }

    // For FIRST_QC: PART_QUALITY_ISSUE requires images/notes
    if (step.stepType === StepType.FIRST_QC && dto.customStatus === 'PART_QUALITY_ISSUE') {
      if (!dto.qualityNotes) {
        throw new BadRequestException('Quality issue requires notes.');
      }
    }

    // Require notes for HOLD / rejection / rework
    if (['HOLD', 'ON_HOLD', 'REWORK_REQUIRED', 'REJECTED'].includes(dto.customStatus)) {
      if (!dto.notes && !dto.qualityNotes) {
        throw new BadRequestException('A reason note is required for this exception status.');
      }
    }

    // Build update data
    const updateData: any = {
      customStatus: dto.customStatus,
      notes: dto.notes || step.notes,
    };

    // Machine assignment
    if (dto.machineId) {
      updateData.assignedMachineId = dto.machineId;
    }
    // Operator assignment
    if (dto.operatorId) {
      updateData.operatorId = dto.operatorId;
    }

    // Time tracking: start
    if (START_STATUSES.includes(dto.customStatus) && !step.startTime) {
      updateData.startTime = new Date();
      updateData.status = StepStatus.IN_PROGRESS;
    } else if (dto.customStatus === 'IN_PROGRESS') {
      updateData.status = StepStatus.IN_PROGRESS;
      if (!step.startTime) updateData.startTime = new Date();
    } else if (dto.customStatus === 'HOLD') {
      updateData.status = StepStatus.DELAYED;
    } else if (dto.customStatus === 'REJECTED') {
      updateData.status = StepStatus.DELAYED;
    } else if (dto.customStatus === 'REWORK_REQUIRED') {
      if (step.stepType !== StepType.FIRST_QC && step.stepType !== StepType.QUALITY_CONTROL) {
        throw new BadRequestException('REWORK_REQUIRED is only supported on QC steps.');
      }
      updateData.status = StepStatus.PENDING;
      updateData.customStatus = null;
      updateData.acknowledgedAt = null;
      updateData.acknowledgedById = null;
      updateData.operatorId = null;
      updateData.endTime = null;
    }

    // Time tracking: end + auto-route
    // -- PARTIAL QUANTITY HANDOFF LOGIC --
    const isTerminal = TERMINAL_STATUSES.includes(dto.customStatus);
    const supportsQtyTracking = step.stepType !== StepType.RAW_MATERIAL_ISSUE && step.totalQty > 1;
    let isPartialCompletion = false;
    let partialCompletedQty: number | null = null;
    let partialRemainingQty: number | null = null;

    if (isTerminal && supportsQtyTracking && dto.completedQty != null) {
      const newCompletedQty = step.completedQty + dto.completedQty;

      if (dto.completedQty > (step.totalQty - step.completedQty)) {
        throw new BadRequestException(
          `Cannot complete ${dto.completedQty} pcs. Only ${step.totalQty - step.completedQty} remaining out of ${step.totalQty}.`
        );
      }

      // Record the handoff
      await this.prisma.quantityHandoff.create({
        data: {
          stepId: step.id,
          quantity: dto.completedQty,
          type: 'PRODUCED',
          handedOffById: userId || null,
          notes: dto.notes || `Partial: ${dto.completedQty} pcs completed (${newCompletedQty}/${step.totalQty})`,
        },
      });

      if (newCompletedQty >= step.totalQty) {
        // All pieces done — fully complete the step
        updateData.completedQty = newCompletedQty;
        updateData.endTime = new Date();
        updateData.status = StepStatus.COMPLETED;
        const startTime = step.startTime || updateData.startTime;
        if (startTime) {
          const durationMs = new Date().getTime() - new Date(startTime).getTime();
          updateData.actualDurationMinutes = Math.round(durationMs / 60000);
        }
      } else {
        // Partial — stay IN_PROGRESS, trigger Batch Split
        isPartialCompletion = true;
        partialCompletedQty = dto.completedQty;
        partialRemainingQty = step.totalQty - dto.completedQty;
        updateData.status = StepStatus.IN_PROGRESS;
        updateData.customStatus = 'IN_PROGRESS';
        // Do not accumulate completedQty on this step, because those pieces are physically moving 
        // to a new cloned item ticket. The original ticket will just shrink in total quantity.
        delete updateData.completedQty;
        delete updateData.endTime;
      }
    } else if (isTerminal) {
      // Non-qty-tracked step or no completedQty provided → original binary completion
      updateData.endTime = new Date();
      updateData.status = dto.customStatus === 'NA' ? StepStatus.SKIPPED : StepStatus.COMPLETED;
      if (supportsQtyTracking) {
        updateData.completedQty = step.totalQty; // mark all done
      }

      // Calculate actual duration
      const startTime = step.startTime || updateData.startTime;
      if (startTime) {
        const durationMs = new Date().getTime() - new Date(startTime).getTime();
        updateData.actualDurationMinutes = Math.round(durationMs / 60000);
      }
    }

    // Quality issue images
    if (dto.qualityImages) {
      updateData.qualityImages = dto.qualityImages;
    }
    if (dto.qualityNotes) {
      updateData.qualityNotes = dto.qualityNotes;
    }

    const updated = await this.prisma.itemWorkflowStep.update({
      where: { id: dto.stepId },
      data: updateData,
      include: {
        workflowStep: { include: { department: true, machine: true } },
        operator: { select: { id: true, name: true, email: true } },
        assignedMachine: true,
      },
    });

    // Create history record (track timeline and exactly what happened)
    if (step.customStatus !== dto.customStatus || step.status !== updated.status) {
      const historyNotes = isPartialCompletion
        ? `Partial completion: ${partialCompletedQty || 0} pcs moved forward. Remaining on this card: ${partialRemainingQty || 0}.`
        : (dto.qualityNotes || dto.notes || null);

      await this.prisma.stepStatusHistory.create({
        data: {
          stepId: step.id,
          status: updated.status,
          customStatus: isPartialCompletion ? `PARTIAL_${dto.customStatus}` : dto.customStatus,
          notes: historyNotes,
          createdById: userId || null,
        },
      });
    }

    if (dto.customStatus === 'REWORK_REQUIRED') {
      await this.reopenPreviousStepForRework(step, dto.qualityNotes || dto.notes || 'Rework requested', userId);
      return updated;
    }

    // If step fully completed (not partial), auto-route to next
    if (isTerminal && !isPartialCompletion) {
      await this.autoRouteToNext(step);

      this.tracking.emitStepCompleted({
        tenantId: step.item.tenantId,
        stepId: step.id,
        itemId: step.itemId,
        departmentId: step.workflowStep.departmentId,
        productName: step.item.productName,
        stepName: step.workflowStep.name,
      });
    } else if (isPartialCompletion && dto.completedQty) {
      // Split the completed pieces into a brand new Item batch so it can move on independently
      await this.splitItemBatch(step.id, dto.completedQty, userId, dto.notes);
    } else if (START_STATUSES.includes(dto.customStatus)) {
      this.tracking.emitStepStarted({
        tenantId: step.item.tenantId,
        stepId: step.id,
        itemId: step.itemId,
        departmentId: step.workflowStep.departmentId,
        operatorName: '',
        productName: step.item.productName,
        stepName: step.workflowStep.name,
      });
    }

    // Create quality alert if needed
    if (dto.customStatus === 'PART_QUALITY_ISSUE' || dto.customStatus === 'REJECTED') {
      await this.prisma.alert.create({
        data: {
          tenantId: step.item.tenantId,
          type: 'QUALITY_ISSUE',
          severity: dto.customStatus === 'REJECTED' ? 'CRITICAL' : 'CRITICAL',
          title: dto.customStatus === 'REJECTED'
            ? `Rejected: ${step.item.productName}`
            : `Quality Issue: ${step.item.productName}`,
          message: dto.qualityNotes || dto.notes || `Quality issue reported at ${step.workflowStep.name}`,
          itemId: step.itemId,
          orderId: step.item.orderId,
        },
      });
    }

    return updated;
  }

  /**
   * Splits a workflow sequence into two parallel independent tracking routes.
   * This clones the Item and all workflow steps.
   * 
   * Wrapped in $transaction for atomicity (Critical #1).
   * Uses rootItemId for base name resolution (4c improvement).
   * Clones step history for audit trail preservation (4c improvement).
   */
  private async splitItemBatch(originalStepId: string, cloneQty: number, userId?: string, notes?: string) {
    if (cloneQty <= 0) return;

    const originalStep = await this.prisma.itemWorkflowStep.findUnique({
      where: { id: originalStepId },
      include: { item: true, workflowStep: true }
    });
    if (!originalStep) return;

    const item = await this.prisma.item.findUnique({
      where: { id: originalStep.itemId },
      include: {
        subProcesses: {
          include: {
            steps: {
              include: { dependencies: true, statusHistory: true }
            }
          }
        }
      }
    });
    if (!item) return;

    // Resolve base product name from root item (not fragile string splitting)
    let baseProductName = item.productName;
    if (item.rootItemId && item.rootItemId !== item.id) {
      const rootItem = await this.prisma.item.findUnique({
        where: { id: item.rootItemId },
        select: { productName: true },
      });
      if (rootItem) baseProductName = rootItem.productName;
    }
    baseProductName = baseProductName.replace(/ - Batch \d+$/, '');

    // Count existing batches for suffix
    const existingSplits = await this.prisma.item.count({
      where: {
        orderId: item.orderId,
        OR: [
          { productName: baseProductName },
          { productName: { startsWith: `${baseProductName} - Batch` } },
        ],
      },
    });
    const batchSuffix = ` - Batch ${existingSplits + 1}`;

    // Ensure the original item HAS a rootItemId before splitting
    if (!item.rootItemId) {
      await this.prisma.item.update({
        where: { id: item.id },
        data: { rootItemId: item.id },
      });
      item.rootItemId = item.id;
    }

    // ── Perform the entire split atomically ──────────────────────
    const { clonedItem, spIdMap, stepIdMap } = await this.prisma.$transaction(async (tx) => {
      // 1. Reduce original item quantity
      await tx.item.update({
        where: { id: item.id },
        data: { quantity: { decrement: cloneQty } },
      });

      // 2. Reduce totalQty on all original steps
      const origSteps = await tx.itemWorkflowStep.findMany({ where: { itemId: item.id } });
      for (const st of origSteps) {
        await tx.itemWorkflowStep.update({
          where: { id: st.id },
          data: {
            totalQty: Math.max(0, st.totalQty - cloneQty),
            completedQty: Math.max(0, st.completedQty - cloneQty),
          },
        });
      }

      // 3. Create cloned Item
      const clone = await tx.item.create({
        data: {
          tenantId: item.tenantId,
          orderId: item.orderId,
          productName: `${baseProductName}${batchSuffix}`,
          type: item.type,
          quantity: cloneQty,
          length: item.length,
          width: item.width,
          height: item.height,
          thickness: item.thickness,
          color: item.color,
          material: item.material,
          requiredRoutes: item.requiredRoutes ? JSON.parse(JSON.stringify(item.requiredRoutes)) : null,
          notes: notes || item.notes,
          managerNotes: item.managerNotes ?? undefined,
          parentItemId: item.id,
          rootItemId: item.rootItemId || item.id,
        },
      });

      const _spIdMap = new Map<string, string>();
      const _stepIdMap = new Map<string, string>();

      // 4. Clone SubProcesses + Steps + StatusHistory
      for (const sp of item.subProcesses) {
        const clonedSp = await tx.itemSubProcess.create({
          data: {
            itemId: clone.id,
            name: sp.name,
            route: sp.route,
            status: sp.status,
            startedAt: sp.startedAt,
            completedAt: sp.completedAt,
          },
        });
        _spIdMap.set(sp.id, clonedSp.id);

        for (const st of sp.steps) {
          const isTargetStep = st.id === originalStep.id;

          const clonedSt = await tx.itemWorkflowStep.create({
            data: {
              itemId: clone.id,
              subProcessId: clonedSp.id,
              workflowStepId: st.workflowStepId,
              stepType: st.stepType,
              status: isTargetStep ? 'COMPLETED' : st.status,
              customStatus: isTargetStep ? 'FINISHED' : st.customStatus,
              sequenceOrder: st.sequenceOrder,
              totalQty: cloneQty,
              completedQty: isTargetStep ? cloneQty : Math.min(st.completedQty, cloneQty),
              acknowledgedAt: st.acknowledgedAt,
              acknowledgedById: st.acknowledgedById,
              operatorId: st.operatorId,
              assignedMachineId: st.assignedMachineId,
              startTime: st.startTime,
              endTime: isTargetStep ? new Date() : st.endTime,
              actualDurationMinutes: st.actualDurationMinutes,
              qualityNotes: st.qualityNotes,
              notes: st.notes,
            },
          });
          _stepIdMap.set(st.id, clonedSt.id);

          if (isTargetStep) {
            await tx.item.update({
              where: { id: clone.id },
              data: { currentStepId: clonedSt.id },
            });
          }

          // Clone status history for completed/target steps (preserve audit trail)
          if (st.status === 'COMPLETED' || st.status === 'SKIPPED' || isTargetStep) {
            for (const hist of (st as any).statusHistory || []) {
              await tx.stepStatusHistory.create({
                data: {
                  stepId: clonedSt.id,
                  status: hist.status,
                  customStatus: hist.customStatus,
                  notes: hist.notes,
                  createdById: hist.createdById,
                },
              });
            }
          }
        }
      }

      // 5. Clone Dependencies
      for (const sp of item.subProcesses) {
        for (const st of sp.steps) {
          for (const dep of st.dependencies) {
            const newStepId = _stepIdMap.get(st.id);
            const newSpId = _spIdMap.get(dep.dependsOnSubProcessId);
            if (newStepId && newSpId) {
              await tx.stepDependency.create({
                data: { stepId: newStepId, dependsOnSubProcessId: newSpId },
              });
            }
          }
        }
      }

      // 6. Record split event on the original step
      await tx.stepStatusHistory.create({
        data: {
          stepId: originalStep.id,
          status: 'IN_PROGRESS' as StepStatus,
          customStatus: 'BATCH_SPLIT',
          notes: `Split ${cloneQty} pcs into "${baseProductName}${batchSuffix}"`,
          createdById: userId || null,
        },
      });

      return { clonedItem: clone, spIdMap: _spIdMap, stepIdMap: _stepIdMap };
    }); // end $transaction

    // 7. Auto-route the cloned batch's target step (outside transaction for tracking events)
    const targetClonedStepId = stepIdMap.get(originalStep.id);
    if (targetClonedStepId) {
      const targetClonedStep = await this.prisma.itemWorkflowStep.findUnique({
        where: { id: targetClonedStepId },
        include: { item: true, workflowStep: { include: { department: true } }, subProcess: true },
      });
      if (targetClonedStep) {
        await this.autoRouteToNext(targetClonedStep);
        this.tracking.emitStepCompleted({
          tenantId: targetClonedStep.item.tenantId,
          stepId: targetClonedStep.id,
          itemId: targetClonedStep.itemId,
          departmentId: targetClonedStep.workflowStep.departmentId,
          productName: targetClonedStep.item.productName,
          stepName: targetClonedStep.workflowStep.name,
        });
      }
    }
  }

  /**
   * After a step completes, automatically route to next step in sequence.
   */
  private async autoRouteToNext(completedStep: any) {
    const subProcessId = completedStep.subProcessId;

    // Find next step in this sub-process
    const nextStep = await this.prisma.itemWorkflowStep.findFirst({
      where: {
        subProcessId,
        sequenceOrder: { gt: completedStep.sequenceOrder },
        status: StepStatus.PENDING,
      },
      orderBy: { sequenceOrder: 'asc' },
      include: { workflowStep: { select: { departmentId: true, name: true, department: true } } },
    });

    if (nextStep) {
      // -- BATCH CONSOLIDATION CHECK (Critical #2 + 4d improvements) --
      // If this is a split batch (rootItemId exists), check if a sibling is already at this next step.
      if (completedStep.item.rootItemId) {
        const siblingStep = await this.prisma.itemWorkflowStep.findFirst({
          where: {
            workflowStepId: nextStep.workflowStepId,
            item: {
              rootItemId: completedStep.item.rootItemId,
              id: { not: completedStep.itemId },
              isMerged: false,
            },
            status: { in: [StepStatus.WAIT_TO_PROCESS, StepStatus.ACKNOWLEDGED, StepStatus.IN_PROGRESS, StepStatus.DELAYED] }
          },
          include: { item: true, workflowStep: { include: { department: true } } }
        });

        if (siblingStep) {
          const qtyToTransfer = completedStep.item.quantity;

          // Perform the entire merge atomically
          await this.prisma.$transaction(async (tx) => {
            // 1. Update sibling item quantity
            await tx.item.update({
              where: { id: siblingStep.itemId },
              data: { quantity: { increment: qtyToTransfer } },
            });

            // 2. Update totalQty on ALL remaining sibling steps (not just the immediate one)
            const remainingSiblingSteps = await tx.itemWorkflowStep.findMany({
              where: {
                itemId: siblingStep.itemId,
                subProcessId: siblingStep.subProcessId,
                status: { notIn: [StepStatus.COMPLETED, StepStatus.SKIPPED] },
              },
            });
            for (const rs of remainingSiblingSteps) {
              await tx.itemWorkflowStep.update({
                where: { id: rs.id },
                data: { totalQty: { increment: qtyToTransfer } },
              });
            }

            // 3. Mark current item as merged
            await tx.item.update({
              where: { id: completedStep.itemId },
              data: { isMerged: true, mergedIntoId: siblingStep.itemId, currentStepId: null },
            });

            // 4. Mark current next step as consolidated
            await tx.itemWorkflowStep.update({
              where: { id: nextStep.id },
              data: { isConsolidated: true, status: StepStatus.SKIPPED },
            });

            // 5. Record merge event on sibling step for audit trail
            await tx.stepStatusHistory.create({
              data: {
                stepId: siblingStep.id,
                status: siblingStep.status,
                customStatus: 'BATCH_MERGED',
                notes: `Absorbed ${qtyToTransfer} pcs from "${completedStep.item.productName}" (now ${siblingStep.item.quantity + qtyToTransfer} total)`,
              },
            });
          }); // end $transaction

          // 6. Alert the department that new pieces were added to their batch
          if (siblingStep.workflowStep?.departmentId) {
            const alert = await this.prisma.alert.create({
              data: {
                tenantId: completedStep.item.tenantId,
                type: 'WORKFLOW_ASSIGNED' as any,
                severity: 'INFO',
                title: `Batch merged: +${qtyToTransfer} pcs added to "${siblingStep.item.productName}"`,
                message: `${completedStep.item.productName} has been consolidated. Total quantity is now ${siblingStep.item.quantity + qtyToTransfer}.`,
                itemId: siblingStep.itemId,
                orderId: completedStep.item.orderId,
                departmentId: siblingStep.workflowStep.departmentId,
              },
            });
            this.tracking.emitNewAlert({
              tenantId: completedStep.item.tenantId,
              alertId: alert.id,
              type: 'WORKFLOW_ASSIGNED',
              title: alert.title,
              message: alert.message,
              itemId: siblingStep.itemId,
              orderId: completedStep.item.orderId,
              departmentId: siblingStep.workflowStep.departmentId,
            });
          }

          return; // Exit early! This batch has been absorbed.
        }
      }

      const nextStepData = await this.buildReadyStepData(
        completedStep.item.tenantId,
        completedStep.subProcess?.route,
        false,
        nextStep.workflowStepId,
      );

      await this.prisma.itemWorkflowStep.update({
        where: { id: nextStep.id },
        data: nextStepData,
      });

      // If the next step is in a DIFFERENT department than the completed step, send an alert!
      if (
        nextStep.workflowStep?.departmentId &&
        completedStep.workflowStep?.departmentId &&
        nextStep.workflowStep.departmentId !== completedStep.workflowStep.departmentId
      ) {
        const targetDeptId = nextStep.workflowStep.departmentId;
        const alert = await this.prisma.alert.create({
          data: {
            tenantId: completedStep.item.tenantId,
            type: 'WORKFLOW_ASSIGNED' as any,
            severity: 'INFO',
            title: `Item transferred to ${nextStep.workflowStep.name}: "${completedStep.item.productName}"`,
            message: `Transferred from ${completedStep.workflowStep.name} in ${completedStep.workflowStep.department?.name || 'previous section'}. Requires acknowledgment.`,
            itemId: completedStep.itemId,
            orderId: completedStep.item.orderId,
            departmentId: targetDeptId,
          },
        });

        this.tracking.emitNewAlert({
          tenantId: completedStep.item.tenantId,
          alertId: alert.id,
          type: 'WORKFLOW_ASSIGNED',
          title: alert.title,
          message: alert.message,
          orderId: completedStep.item.orderId,
          itemId: completedStep.itemId,
          departmentId: targetDeptId,
        });
      }

      // Update current step pointer
      await this.prisma.item.update({
        where: { id: completedStep.itemId },
        data: { currentStepId: nextStep.id },
      });
    } else {
      // No more steps in this sub-process → mark complete
      if (subProcessId) {
        await this.prisma.itemSubProcess.update({
          where: { id: subProcessId },
          data: {
            status: SubProcessStatus.COMPLETED,
            completedAt: new Date(),
          },
        });
      }

      // Check if all sub-processes for this item are complete
      const allSubs = await this.prisma.itemSubProcess.findMany({
        where: { itemId: completedStep.itemId },
      });

      const allComplete = allSubs.every(sp => sp.status === SubProcessStatus.COMPLETED);

      if (allComplete) {
        // Clear current step
        await this.prisma.item.update({
          where: { id: completedStep.itemId },
          data: { currentStepId: null },
        });

        // Check if all items in order are done
        await this.checkOrderCompletion(completedStep.item.orderId);
      } else {
        // Check if any blocked steps can now proceed (dependency resolved)
        await this.checkUnblockDependentSteps(completedStep.itemId);
      }
    }
  }

  /**
   * When a sub-process completes, check if dependent steps in other
   * sub-processes can now be unblocked.
   */
  private async checkUnblockDependentSteps(itemId: string) {
    const blockedSteps = await this.prisma.itemWorkflowStep.findMany({
      where: {
        itemId,
        status: StepStatus.PENDING,
        dependencies: { some: {} },
      },
      include: {
        dependencies: { include: { dependsOnSubProcess: true } },
        item: { select: { tenantId: true, orderId: true } },
        subProcess: { select: { route: true } },
      },
    });

    for (const step of blockedSteps) {
      const allDepsComplete = step.dependencies.every(
        dep => dep.dependsOnSubProcess.status === SubProcessStatus.COMPLETED,
      );

      if (allDepsComplete) {
        // Check if previous steps in same sub-process are done
        const previousIncomplete = await this.prisma.itemWorkflowStep.findFirst({
          where: {
            subProcessId: step.subProcessId,
            sequenceOrder: { lt: step.sequenceOrder },
            status: { notIn: [StepStatus.COMPLETED, StepStatus.SKIPPED] },
          },
        });

        if (!previousIncomplete) {
          const unlockedStepData = await this.buildReadyStepData(
            step.item?.tenantId || 'default-tenant',
            step.subProcess?.route,
            step.sequenceOrder === 1,
            step.workflowStepId,
          );

          const unlockedStep = await this.prisma.itemWorkflowStep.update({
            where: { id: step.id },
            data: unlockedStepData,
            include: { 
              item: { select: { productName: true, order: { select: { orderNumber: true } } } },
              workflowStep: { select: { departmentId: true, name: true } }
            }
          });

          // Generate alert for the newly unlocked department route
          if (unlockedStep.workflowStep?.departmentId) {
            const alert = await this.prisma.alert.create({
              data: {
                tenantId: step.item?.tenantId || 'default-tenant',
                type: 'WORKFLOW_ASSIGNED' as any,
                severity: 'INFO',
                title: `Sequence Unlocked: New part routed to ${unlockedStep.workflowStep.name}`,
                message: `Order #${unlockedStep.item.order?.orderNumber || '-'} - "${unlockedStep.item.productName}". Dependent process completed.`,
                itemId,
                orderId: step.item?.orderId,
                departmentId: unlockedStep.workflowStep.departmentId
              }
            });

            await this.tracking.emitNewAlert({
              tenantId: step.item?.tenantId || 'default-tenant',
              alertId: alert.id,
              type: 'WORKFLOW_ASSIGNED',
              title: alert.title,
              message: alert.message,
              orderId: step.item?.orderId || undefined,
              itemId,
              departmentId: alert.departmentId || undefined
            });
          }
        }
      }
    }
  }

  // -- Quality Issue -----------------------------------------

  /**
   * Submit a quality issue for a QC step with images and notes.
   */
  async submitQualityIssue(dto: QualityIssueDto) {
    return this.updateStepStatus({
      stepId: dto.stepId,
      customStatus: 'PART_QUALITY_ISSUE',
      qualityImages: dto.images,
      qualityNotes: dto.notes,
    });
  }

  // -- Work Center View --------------------------------------

  /**
   * Get items visible to a specific department/work center.
   * Only returns steps in WAIT_TO_PROCESS, ACKNOWLEDGED, or IN_PROGRESS
   * that belong to the given department.
   */
  async getWorkCenterItems(departmentId: string, tenantId: string) {
    const steps = await this.prisma.itemWorkflowStep.findMany({
      where: {
        workflowStep: { departmentId },
        item: {
          tenantId,
          isMerged: false,
          order: { status: { notIn: [OrderStatus.CANCELLED, OrderStatus.COMPLETED, OrderStatus.DRAFT] } },
        },
        status: {
          in: [StepStatus.WAIT_TO_PROCESS, StepStatus.ACKNOWLEDGED, StepStatus.IN_PROGRESS, StepStatus.DELAYED],
        },
      },
      include: {
        item: {
          include: {
            order: {
              select: {
                id: true,
                orderNumber: true,
                clientName: true,
                priority: true,
                dueDate: true,
                woodPanelSupervisor: { select: { id: true, name: true } },
              },
            },
          },
        },
        subProcess: true,
        workflowStep: {
          include: { department: true, machine: true },
        },
        operator: { select: { id: true, name: true } },
        acknowledgedBy: { select: { id: true, name: true } },
        assignedMachine: true,
        dependencies: { include: { dependsOnSubProcess: true } },
      },
      orderBy: [
        { status: 'asc' },
        { createdAt: 'asc' },
      ],
    });

    // Resolve per-route managerNotes to the relevant string for each step's route
    return steps.map(step => {
      const raw = step.item.managerNotes;
      let resolvedNote: string | null = null;

      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        // JSON format: { _global: "...", WOOD: "...", METAL: "...", PAINTING: "..." }
        const notes = raw as Record<string, string>;
        const route = step.subProcess?.route;
        resolvedNote = (route && notes[route]) || notes['_global'] || null;
      } else if (typeof raw === 'string') {
        // Legacy plain string — show to everyone
        resolvedNote = raw;
      }

      return {
        ...step,
        item: {
          ...step.item,
          managerNotes: resolvedNote,
        },
      };
    });
  }

  // -- Progress Tracking -------------------------------------

  async getItemProgress(itemId: string) {
    const item = await this.prisma.item.findFirst({
      where: { id: itemId },
      include: {
        subProcesses: {
          include: {
            steps: {
              include: {
                workflowStep: { include: { department: true, machine: true } },
                operator: { select: { id: true, name: true, email: true } },
                acknowledgedBy: { select: { id: true, name: true } },
                assignedMachine: true,
                dependencies: { include: { dependsOnSubProcess: true } },
              },
              orderBy: { sequenceOrder: 'asc' },
            },
          },
        },
      },
    });

    if (!item) throw new NotFoundException('Item not found');

    const subProcessProgress = item.subProcesses.map(sp => {
      const completed = sp.steps.filter(
        s => s.status === StepStatus.COMPLETED || s.status === StepStatus.SKIPPED,
      ).length;
      const total = sp.steps.length;

      return {
        subProcessId: sp.id,
        name: sp.name,
        route: sp.route,
        status: sp.status,
        startedAt: sp.startedAt,
        completedAt: sp.completedAt,
        progress: total > 0 ? Math.round((completed / total) * 100) : 0,
        totalSteps: total,
        completedSteps: completed,
        steps: sp.steps,
        currentStep: sp.steps.find(s =>
          ['WAIT_TO_PROCESS', 'ACKNOWLEDGED', 'IN_PROGRESS'].includes(s.status),
        ) || null,
      };
    });

    const totalSteps = subProcessProgress.reduce((sum, sp) => sum + sp.totalSteps, 0);
    const completedSteps = subProcessProgress.reduce((sum, sp) => sum + sp.completedSteps, 0);

    return {
      itemId,
      productName: item.productName,
      material: item.material,
      requiredRoutes: item.requiredRoutes,
      overallProgress: totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0,
      totalSteps,
      completedSteps,
      subProcesses: subProcessProgress,
    };
  }

  async getOrderProgress(orderId: string) {
    const items = await this.prisma.item.findMany({
      where: { orderId },
      include: {
        subProcesses: {
          include: {
            steps: {
              include: {
                workflowStep: { include: { department: true } },
              },
              orderBy: { sequenceOrder: 'asc' },
            },
          },
        },
      },
    });

    let totalSteps = 0;
    let completedSteps = 0;

    const itemProgress = items.map(item => {
      let itemTotal = 0;
      let itemCompleted = 0;

      const subProcesses = item.subProcesses.map(sp => {
        const completed = sp.steps.filter(
          s => s.status === 'COMPLETED' || s.status === 'SKIPPED',
        ).length;
        itemTotal += sp.steps.length;
        itemCompleted += completed;

        const current = sp.steps.find(
          s => ['WAIT_TO_PROCESS', 'ACKNOWLEDGED', 'IN_PROGRESS'].includes(s.status),
        );

        // Calculate qty-weighted progress for this sub-process
        let spWeightedProgress = 0;
        let spTotalWeight = 0;
        for (const s of sp.steps) {
          const stepWeight = s.totalQty || 1;
          spTotalWeight += stepWeight;
          if (s.status === 'COMPLETED' || s.status === 'SKIPPED') {
            spWeightedProgress += stepWeight;
          } else if (s.completedQty > 0 && s.totalQty > 0) {
            spWeightedProgress += (s.completedQty / s.totalQty) * stepWeight;
          }
        }

        return {
          subProcessId: sp.id,
          name: sp.name,
          route: sp.route,
          status: sp.status,
          totalSteps: sp.steps.length,
          completedSteps: completed,
          progress: spTotalWeight > 0 ? Math.round((spWeightedProgress / spTotalWeight) * 100) : 0,
          currentStep: current?.workflowStep?.name || null,
          currentDepartment: current?.workflowStep?.department?.name || null,
          steps: sp.steps.map(s => ({
            stepId: s.id,
            stepName: s.workflowStep?.name || 'Step',
            stepType: s.stepType,
            status: s.status,
            customStatus: s.customStatus,
            department: s.workflowStep?.department?.name || null,
            departmentId: s.workflowStep?.departmentId || null,
            sequenceOrder: s.sequenceOrder,
            totalQty: s.totalQty,
            completedQty: s.completedQty,
          })),
        };
      });

      // Calculate qty-weighted item progress
      let itemWeightedProgress = 0;
      let itemTotalWeight = 0;
      for (const sp of item.subProcesses) {
        for (const s of sp.steps) {
          const stepWeight = s.totalQty || 1;
          itemTotalWeight += stepWeight;
          if (s.status === 'COMPLETED' || s.status === 'SKIPPED') {
            itemWeightedProgress += stepWeight;
          } else if (s.completedQty > 0 && s.totalQty > 0) {
            itemWeightedProgress += (s.completedQty / s.totalQty) * stepWeight;
          }
        }
      }

      totalSteps += itemTotal;
      completedSteps += itemCompleted;

      return {
        itemId: item.id,
        productName: item.productName,
        material: item.material,
        quantity: item.quantity,
        progress: itemTotalWeight > 0 ? Math.round((itemWeightedProgress / itemTotalWeight) * 100) : 0,
        subProcesses,
      };
    });

    // Overall qty-weighted progress
    let overallWeighted = 0;
    let overallTotalWeight = 0;
    for (const item of items) {
      for (const sp of item.subProcesses) {
        for (const s of sp.steps) {
          const w = s.totalQty || 1;
          overallTotalWeight += w;
          if (s.status === 'COMPLETED' || s.status === 'SKIPPED') {
            overallWeighted += w;
          } else if (s.completedQty > 0 && s.totalQty > 0) {
            overallWeighted += (s.completedQty / s.totalQty) * w;
          }
        }
      }
    }

    return {
      orderId,
      overallProgress: overallTotalWeight > 0 ? Math.round((overallWeighted / overallTotalWeight) * 100) : 0,
      totalSteps,
      completedSteps,
      items: itemProgress,
    };
  }

  /**
   * Get all active (in-progress) steps across all items,
   * optionally filtered by department.
   */
  async getActiveSteps(tenantId: string, departmentId?: string, user?: any) {
    const where: any = {
      status: { in: [StepStatus.IN_PROGRESS, StepStatus.WAIT_TO_PROCESS, StepStatus.ACKNOWLEDGED] },
      item: { 
        tenantId,
        order: { status: { notIn: [OrderStatus.CANCELLED, OrderStatus.COMPLETED, OrderStatus.DRAFT] } },
      },
    };

    // For non-admin users, auto-filter by their department if no explicit departmentId is provided
    if (departmentId) {
      where.workflowStep = { departmentId };
    } else if (user && !this.canBypassDeptFilter(user)) {
      where.workflowStep = { departmentId: user.departmentId };
    }

    return this.prisma.itemWorkflowStep.findMany({
      where,
      include: {
        item: {
          include: {
            order: { select: { id: true, orderNumber: true, clientName: true, priority: true, dueDate: true } },
          },
        },
        subProcess: true,
        workflowStep: { include: { department: true, machine: true } },
        operator: { select: { id: true, name: true } },
        assignedMachine: true,
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  // -- Barcode Resolution -------------------------------------

  async scanBarcode(code: string, tenantId: string) {
    if (!code) throw new BadRequestException('Empty barcode');

    const trimmedCode = code.trim();
    const parsedBarcode = parseBarcode(trimmedCode);
    let item = null;

    // 1. Resolve canonical PMS barcode first
    if (parsedBarcode?.kind === 'ITEM') {
      item = await this.prisma.item.findFirst({
        where: { id: parsedBarcode.itemId, tenantId },
        include: { order: true },
      });
    } else if (parsedBarcode?.kind === 'ORDER') {
      item = await this.prisma.item.findFirst({
        where: {
          tenantId,
          order: { orderNumber: { equals: parsedBarcode.orderNumber, mode: 'insensitive' } },
        },
        include: { order: true },
      });
    }

    // 2. Legacy direct Item ID (UUID)
    if (!item) {
      item = await this.prisma.item.findFirst({
        where: { id: trimmedCode, tenantId },
        include: { order: true },
      });
    }

    // 3. Parse legacy Order-ProductName (e.g. "ORD-001-Desk")
    if (!item && trimmedCode.includes('-')) {
      const parts = trimmedCode.split('-');
      const prodName = parts.pop()?.trim();
      const ordNum = parts.join('-').trim();
      
      if (prodName && ordNum) {
        item = await this.prisma.item.findFirst({
          where: {
            tenantId,
            order: { orderNumber: { equals: ordNum, mode: 'insensitive' } },
            productName: { equals: prodName, mode: 'insensitive' },
          },
          include: { order: true },
        });
      }
    }

    // 4. Fallback: Search for batch numbers in notes, productName, or match whole order number
    if (!item) {
      item = await this.prisma.item.findFirst({
        where: {
          tenantId,
          OR: [
            { notes: { contains: trimmedCode, mode: 'insensitive' } },
            { productName: { contains: trimmedCode, mode: 'insensitive' } },
            { order: { orderNumber: { equals: trimmedCode, mode: 'insensitive' } } },
          ],
        },
        include: { order: true },
      });
    }

    if (!item) {
      throw new NotFoundException(`Barcode '${code}' matched no active items`);
    }

    // Get the item's active steps
    const activeSteps = await this.prisma.itemWorkflowStep.findMany({
      where: {
        itemId: item.id,
        status: { in: [StepStatus.WAIT_TO_PROCESS, StepStatus.ACKNOWLEDGED, StepStatus.IN_PROGRESS, StepStatus.DELAYED] },
      },
      include: {
        workflowStep: { include: { department: true } },
        assignedMachine: true,
        statusHistory: {
          orderBy: { createdAt: 'desc' },
          include: { createdBy: { select: { name: true } } }
        }
      },
    });

    return {
      item: { id: item.id, productName: item.productName, material: item.material, quantity: item.quantity },
      order: { orderNumber: item.order.orderNumber, clientName: item.order.clientName },
      activeSteps,
    };
  }

  /**
   * Get all sub-processes for an item (for multi-route visualization).
   */
  async getItemSubProcesses(itemId: string) {
    return this.prisma.itemSubProcess.findMany({
      where: { itemId },
      include: {
        steps: {
          include: {
            workflowStep: { include: { department: true, machine: true } },
            operator: { select: { id: true, name: true } },
            assignedMachine: true,
          },
          orderBy: { sequenceOrder: 'asc' },
        },
      },
    });
  }

  // -- Helper ------------------------------------------------

  private async checkOrderCompletion(orderId: string) {
    // Important #6: Exclude merged items — they've been absorbed into siblings
    const items = await this.prisma.item.findMany({
      where: { orderId, isMerged: false },
      include: {
        subProcesses: true,
        workflowSteps: { where: { subProcessId: null } },
      },
    });

    const allDone = items.every(item => {
      const hasSubprocs = item.subProcesses.length > 0;
      const subsDone = hasSubprocs && item.subProcesses.every(sp => sp.status === SubProcessStatus.COMPLETED);
      
      const hasFlatSteps = item.workflowSteps.length > 0;
      const flatDone = hasFlatSteps && item.workflowSteps.every(s => s.status === StepStatus.COMPLETED || s.status === StepStatus.SKIPPED);
      
      return (hasSubprocs ? subsDone : true) && (hasFlatSteps ? flatDone : true) && (hasSubprocs || hasFlatSteps);
    });

    if (allDone) {
      await this.prisma.productionOrder.update({
        where: { id: orderId },
        data: { 
          status: 'COMPLETED',
          completedAt: new Date(),
        },
      });

      const order = await this.prisma.productionOrder.findUnique({
        where: { id: orderId },
      });
      if (order) {
        // Stage 1 — transfer accumulated WIP to COGS on completion.
        // No-op when GL setting wipMode=DIRECT_COGS.
        await this.productionAccounting.postWipToCogsTransfer({
          tenantId: order.tenantId,
          orderId: order.id,
          orderNumber: order.orderNumber,
        });

        this.tracking.emitOrderCompleted({
          tenantId: order.tenantId,
          orderId: order.id,
          orderNumber: order.orderNumber,
        });

        // Nice #14: Create persistent alert so managers see completion even if offline
        await this.prisma.alert.create({
          data: {
            tenantId: order.tenantId,
            type: 'WORKFLOW_ASSIGNED' as any,
            severity: 'INFO',
            title: `Order Completed: #${order.orderNumber}`,
            message: `All items in order #${order.orderNumber} for ${order.clientName} have been completed.`,
            orderId: order.id,
          },
        });
      }
    }
  }

  async getBatchSiblings(itemId: string) {
    const item = await this.prisma.item.findUnique({
      where: { id: itemId },
      select: { rootItemId: true, id: true, productName: true }
    });

    if (!item) return [];

    const rootId = item.rootItemId || item.id;

    // Find all items in the family that are not merged
    const family = await this.prisma.item.findMany({
      where: {
        isMerged: false,
        OR: [
          { id: rootId },
          { rootItemId: rootId }
        ]
      },
      include: {
        workflowSteps: {
          where: {
            status: { in: [StepStatus.WAIT_TO_PROCESS, StepStatus.ACKNOWLEDGED, StepStatus.IN_PROGRESS, StepStatus.DELAYED] }
          },
          include: {
            workflowStep: { include: { department: true } }
          }
        },
        subProcesses: {
          include: {
            steps: {
              where: {
                status: { in: [StepStatus.WAIT_TO_PROCESS, StepStatus.ACKNOWLEDGED, StepStatus.IN_PROGRESS, StepStatus.DELAYED] }
              },
              include: {
                workflowStep: { include: { department: true } }
              }
            }
          }
        }
      },
      orderBy: { createdAt: 'asc' }
    });

    return family;
  }
}
