import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TrackingGateway } from '../tracking/tracking.gateway';
import { StepStatus } from '@prisma/client';

interface ItemChange {
  itemId: string;
  changes: Record<string, { old: any; new: any }>;
}

interface CreateAmendmentDto {
  reason: string;
  itemChanges: ItemChange[];
  autoApprove?: boolean;
}

@Injectable()
export class AmendmentsService {
  private readonly logger = new Logger(AmendmentsService.name);

  constructor(
    private prisma: PrismaService,
    private tracking: TrackingGateway,
  ) {}

  // ── List amendments for an order ─────────────────────────────
  async list(orderId: string, tenantId: string) {
    return this.prisma.orderAmendment.findMany({
      where: { orderId, tenantId },
      include: {
        requestedBy: { select: { id: true, name: true } },
        approvedBy: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  // ── Get single amendment ─────────────────────────────────────
  async getOne(orderId: string, amendmentId: string, tenantId: string) {
    const amendment = await this.prisma.orderAmendment.findFirst({
      where: { id: amendmentId, orderId, tenantId },
      include: {
        requestedBy: { select: { id: true, name: true } },
        approvedBy: { select: { id: true, name: true } },
        order: { select: { id: true, orderNumber: true, clientName: true, status: true } },
      },
    });
    if (!amendment) throw new NotFoundException('Amendment not found');
    return amendment;
  }

  // ── Create amendment request (with automatic impact analysis) ─
  async create(orderId: string, dto: CreateAmendmentDto, tenantId: string, userId: string) {
    // 1. Validate order exists and is not completed/cancelled
    const order = await this.prisma.productionOrder.findFirst({
      where: { id: orderId, tenantId },
      include: {
        items: {
          include: {
            workflowSteps: {
              include: { workflowStep: { include: { department: true } } },
              orderBy: { sequenceOrder: 'asc' },
            },
          },
        },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (['COMPLETED', 'CANCELLED'].includes(order.status)) {
      throw new BadRequestException('Cannot amend a completed or cancelled order');
    }

    // 2. Check no pending amendment already exists
    const pendingExists = await this.prisma.orderAmendment.findFirst({
      where: { orderId, tenantId, status: 'PENDING' },
    });
    if (pendingExists) {
      throw new BadRequestException('An amendment is already pending for this order. Approve or reject it first.');
    }

    // 3. Analyze impact for each changed item
    const changesWithImpact: any[] = [];
    const affectedDepartmentIds = new Set<string>();
    let maxImpact = 'LOW';

    for (const itemChange of dto.itemChanges) {
      const item = order.items.find(i => i.id === itemChange.itemId);
      if (!item) throw new NotFoundException(`Item ${itemChange.itemId} not found in this order`);

      // Determine item's production status
      const stepStatuses = item.workflowSteps.map(s => s.status);
      let itemImpact = 'LOW';
      let productionStatus = 'NOT_STARTED';

      if (stepStatuses.some(s => s === StepStatus.COMPLETED)) {
        itemImpact = 'CRITICAL';
        productionStatus = 'COMPLETED';
      } else if (stepStatuses.some(s => s === StepStatus.IN_PROGRESS)) {
        itemImpact = 'HIGH';
        productionStatus = 'IN_PROGRESS';
      } else if (stepStatuses.some(s => s === StepStatus.ACKNOWLEDGED)) {
        itemImpact = 'MEDIUM';
        productionStatus = 'ACKNOWLEDGED';
      } else {
        itemImpact = 'LOW';
        productionStatus = 'WAIT_TO_PROCESS';
      }

      // Collect affected departments
      for (const ws of item.workflowSteps) {
        if (ws.workflowStep?.departmentId) {
          affectedDepartmentIds.add(ws.workflowStep.departmentId);
        }
      }

      // Build per-field change records
      const fieldChanges: any[] = [];
      for (const [field, values] of Object.entries(itemChange.changes)) {
        fieldChanges.push({
          itemId: item.id,
          itemName: item.productName,
          field,
          oldValue: String(values.old ?? ''),
          newValue: String(values.new ?? ''),
          productionStatus,
          itemImpact,
        });
      }

      changesWithImpact.push(...fieldChanges);

      // Track max impact
      const levels = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
      if (levels.indexOf(itemImpact) > levels.indexOf(maxImpact)) {
        maxImpact = itemImpact;
      }
    }

    // 4. Generate amendment number (ORD-XXXX-AMD-N)
    const existingCount = await this.prisma.orderAmendment.count({
      where: { orderId, tenantId },
    });
    const amendmentNumber = `${order.orderNumber}-AMD-${existingCount + 1}`;

    // 5. Create the amendment record
    const amendment = await this.prisma.orderAmendment.create({
      data: {
        tenantId,
        orderId,
        amendmentNumber,
        reason: dto.reason,
        impactLevel: maxImpact,
        changesJson: changesWithImpact,
        requestedById: userId,
      },
      include: {
        requestedBy: { select: { id: true, name: true } },
        order: { select: { id: true, orderNumber: true } },
      },
    });

    // 6. Create alert for managers
    await this.prisma.alert.create({
      data: {
        tenantId,
        type: 'ORDER_AMENDMENT' as any,
        severity: maxImpact === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
        title: `Amendment Request: ${order.orderNumber}`,
        message: `${changesWithImpact.length} field change(s) requested. Impact: ${maxImpact}. Reason: ${dto.reason}`,
        orderId,
      },
    });

    // 7. Fire real-time amendment alert to affected departments
    this.tracking.emitAmendmentAlert({
      tenantId,
      amendmentId: amendment.id,
      orderId,
      orderNumber: order.orderNumber,
      severity: maxImpact === 'CRITICAL' || maxImpact === 'HIGH' ? 'CRITICAL' : 'WARNING',
      affectedDepartmentIds: Array.from(affectedDepartmentIds),
      changes: changesWithImpact.map(c => ({
        itemName: c.itemName,
        field: c.field,
        oldValue: c.oldValue,
        newValue: c.newValue,
        productionStatus: c.productionStatus,
      })),
      requestedBy: amendment.requestedBy.name,
      reason: dto.reason,
    });

    // 8. Audit log
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId,
        action: 'CREATE' as any,
        entity: 'ORDER',
        orderId,
        entityId: amendment.id,
        newValue: {
          event: 'AMENDMENT_REQUESTED',
          amendmentNumber,
          impactLevel: maxImpact,
          changes: changesWithImpact,
        } as any,
      },
    });

    this.logger.log(`Amendment ${amendmentNumber} created for order ${order.orderNumber} (impact: ${maxImpact})`);
    if (dto.autoApprove) {
      return this.approve(orderId, amendment.id, tenantId, userId);
    }
    return amendment;
  }

  // ── Approve amendment ────────────────────────────────────────
  async approve(orderId: string, amendmentId: string, tenantId: string, userId: string) {
    const amendment = await this.prisma.orderAmendment.findFirst({
      where: { id: amendmentId, orderId, tenantId, status: 'PENDING' },
    });
    if (!amendment) throw new NotFoundException('Pending amendment not found');

    // Update status to APPROVED then apply
    await this.prisma.orderAmendment.update({
      where: { id: amendmentId },
      data: { status: 'APPROVED', approvedById: userId },
    });

    // Apply the changes
    await this.apply(amendment, tenantId, userId);

    // Mark as applied
    const applied = await this.prisma.orderAmendment.update({
      where: { id: amendmentId },
      data: { status: 'APPLIED', appliedAt: new Date() },
      include: {
        requestedBy: { select: { id: true, name: true } },
        approvedBy: { select: { id: true, name: true } },
        order: { select: { id: true, orderNumber: true } },
      },
    });

    // Audit log
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId,
        action: 'UPDATE' as any,
        entity: 'ORDER',
        orderId,
        entityId: amendmentId,
        newValue: { event: 'AMENDMENT_APPROVED_AND_APPLIED', amendmentNumber: amendment.amendmentNumber } as any,
      },
    });

    this.logger.log(`Amendment ${amendment.amendmentNumber} approved and applied by ${userId}`);
    return applied;
  }

  // ── Reject amendment ─────────────────────────────────────────
  async reject(orderId: string, amendmentId: string, tenantId: string, userId: string, rejectionReason?: string) {
    const amendment = await this.prisma.orderAmendment.findFirst({
      where: { id: amendmentId, orderId, tenantId, status: 'PENDING' },
    });
    if (!amendment) throw new NotFoundException('Pending amendment not found');

    const rejected = await this.prisma.orderAmendment.update({
      where: { id: amendmentId },
      data: {
        status: 'REJECTED',
        approvedById: userId,
        rejectionReason: rejectionReason || 'Rejected by manager',
      },
      include: {
        requestedBy: { select: { id: true, name: true } },
        approvedBy: { select: { id: true, name: true } },
        order: { select: { id: true, orderNumber: true } },
      },
    });

    // Audit log
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId,
        action: 'UPDATE' as any,
        entity: 'ORDER',
        orderId,
        entityId: amendmentId,
        newValue: {
          event: 'AMENDMENT_REJECTED',
          amendmentNumber: amendment.amendmentNumber,
          rejectionReason: rejectionReason || 'Rejected by manager',
        } as any,
      },
    });

    this.logger.log(`Amendment ${amendment.amendmentNumber} rejected by ${userId}`);
    return rejected;
  }

  // ── Apply amendment changes ──────────────────────────────────
  private async apply(amendment: any, tenantId: string, userId: string) {
    const changes = amendment.changesJson as any[];
    // Group changes by itemId
    const itemMap = new Map<string, any[]>();
    for (const change of changes) {
      const arr = itemMap.get(change.itemId) || [];
      arr.push(change);
      itemMap.set(change.itemId, arr);
    }

    for (const [itemId, itemChanges] of itemMap.entries()) {
      const item = await this.prisma.item.findFirst({
        where: { id: itemId, tenantId },
        include: {
          workflowSteps: {
            include: { workflowStep: true },
            orderBy: { sequenceOrder: 'asc' },
          },
        },
      });
      if (!item) continue;

      const impact = itemChanges[0]?.itemImpact || 'LOW';

      if (impact === 'LOW' || impact === 'MEDIUM') {
        // ── SAFE: Update item fields directly ──────────────────
        const updateData: any = {};
        for (const change of itemChanges) {
          switch (change.field) {
            case 'quantity': updateData.quantity = Number(change.newValue); break;
            case 'color': updateData.color = change.newValue; break;
            case 'length': updateData.length = Number(change.newValue); break;
            case 'width': updateData.width = Number(change.newValue); break;
            case 'height': updateData.height = Number(change.newValue); break;
            case 'thickness': updateData.thickness = Number(change.newValue); break;
            case 'notes': updateData.notes = change.newValue; break;
            case 'productName': updateData.productName = change.newValue; break;
          }
        }
        await this.prisma.item.update({ where: { id: itemId }, data: updateData });
        this.logger.log(`Amendment: Updated item ${itemId} in-place (impact: ${impact})`);
      } else {
        // ── HIGH/CRITICAL: Cancel old item + create replacement ──
        // 1. Cancel all active steps on the old item
        await this.prisma.itemWorkflowStep.updateMany({
          where: {
            itemId,
            status: { in: ['WAIT_TO_PROCESS', 'ACKNOWLEDGED', 'IN_PROGRESS', 'QUEUED', 'PENDING'] as StepStatus[] },
          },
          data: { status: 'SKIPPED' as StepStatus, customStatus: 'AMENDED_CANCELLED' },
        });

        // 2. Mark completed steps with amendment tag
        await this.prisma.itemWorkflowStep.updateMany({
          where: { itemId, status: 'COMPLETED' },
          data: { customStatus: 'AMENDED_WASTED' },
        });

        // Clear currentStepId
        await this.prisma.item.update({
          where: { id: itemId },
          data: { currentStepId: null, notes: `${item.notes || ''} [AMENDED → replaced]`.trim() },
        });

        // 3. Build replacement item data
        const newItemData: any = {
          tenantId,
          orderId: item.orderId,
          productName: item.productName,
          normalizedName: item.normalizedName,
          type: item.type,
          quantity: item.quantity,
          length: item.length,
          width: item.width,
          height: item.height,
          thickness: item.thickness,
          color: item.color,
          material: item.material,
          notes: `[Replacement via ${amendment.amendmentNumber}] ${item.notes || ''}`.trim(),
          sortOrder: item.sortOrder,
          sortLabel: item.sortLabel,
        };

        // Apply the field changes
        for (const change of itemChanges) {
          switch (change.field) {
            case 'quantity': newItemData.quantity = Number(change.newValue); break;
            case 'color': newItemData.color = change.newValue; break;
            case 'length': newItemData.length = Number(change.newValue); break;
            case 'width': newItemData.width = Number(change.newValue); break;
            case 'height': newItemData.height = Number(change.newValue); break;
            case 'thickness': newItemData.thickness = Number(change.newValue); break;
            case 'notes': newItemData.notes = change.newValue; break;
            case 'productName': newItemData.productName = change.newValue; break;
          }
        }

        // 4. Create replacement item
        const newItem = await this.prisma.item.create({ data: newItemData });

        // 5. Re-assign same workflow steps from the original item's template
        if (item.workflowSteps.length > 0) {
          const workflowId = item.workflowSteps[0]?.workflowStep?.workflowId;
          if (workflowId) {
            const template = await this.prisma.workflow.findUnique({
              where: { id: workflowId },
              include: { steps: { orderBy: { sequenceOrder: 'asc' } } },
            });
            if (template?.steps?.length) {
              for (const step of template.steps) {
                await this.prisma.itemWorkflowStep.create({
                  data: {
                    itemId: newItem.id,
                    workflowStepId: step.id,
                    sequenceOrder: step.sequenceOrder,
                    status: 'WAIT_TO_PROCESS',
                    stepType: (step as any).stepType || 'PROCESSING',
                    totalQty: newItem.quantity || 1,
                  } as any,
                });
              }
            }
          }
        }

        this.logger.log(`Amendment: Cancelled item ${itemId}, created replacement ${newItem.id} (impact: ${impact})`);
      }
    }
  }
}
