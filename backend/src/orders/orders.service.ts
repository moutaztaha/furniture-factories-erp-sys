import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { buildPaginatedResponse } from '../common/dto/pagination.dto';
import { CreateOrderDto, UpdateOrderDto, ListOrdersDto } from './orders.dto';
import { DepartmentType, OrderStatus, Role, StepStatus } from '@prisma/client';
import { TrackingGateway } from '../tracking/tracking.gateway';
import { WorkflowsService } from '../workflows/workflows.service';
import { SuggestionsService } from '../suggestions/suggestions.service';
import { InventoryService } from '../inventory/inventory.service';
import { ProductionAccountingService } from '../accounting/production-accounting.service';
import { sanitizeUploadedFileName } from '../common/filename-utils';
import * as ExcelJS from 'exceljs';

// Monkey patch ExcelJS to fix OpenXML sheetPr child element rendering order.
// ExcelJS by default renders pageSetUpPr before outlinePr, violating the OpenXML schema and corrupting files.
try {
  const SheetPropertiesXform = require('exceljs/lib/xlsx/xform/sheet/sheet-properties-xform');
  if (SheetPropertiesXform && SheetPropertiesXform.prototype && SheetPropertiesXform.prototype.render) {
    SheetPropertiesXform.prototype.render = function(xmlStream: any, model: any) {
      if (model) {
        xmlStream.addRollback();
        xmlStream.openNode('sheetPr');

        let inner = false;
        inner = this.map.tabColor.render(xmlStream, model.tabColor) || inner;
        inner = this.map.outlinePr.render(xmlStream, model.outlineProperties) || inner;
        inner = this.map.pageSetUpPr.render(xmlStream, model.pageSetup) || inner;

        if (inner) {
          xmlStream.closeNode();
          xmlStream.commit();
        } else {
          xmlStream.rollback();
        }
      }
    };
  }
} catch (e) {
  console.error('Failed to monkey patch ExcelJS SheetPropertiesXform rendering order', e);
}

// Valid status transitions
const STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  DRAFT: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['IN_PROGRESS', 'ON_HOLD', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'ON_HOLD', 'CANCELLED'],
  ON_HOLD: ['IN_PROGRESS', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

// Roles that bypass department-level filtering
const BYPASS_ROLES = ['ADMIN', 'PRODUCTION_MANAGER'];

@Injectable()
export class OrdersService implements OnModuleInit {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private prisma: PrismaService,
    private tracking: TrackingGateway,
    private workflowsService: WorkflowsService,
    private suggestionsService: SuggestionsService,
    private inventoryService: InventoryService,
    private productionAccounting: ProductionAccountingService,
  ) {}

  async onModuleInit() {
    try {
      await this.prisma.$executeRawUnsafe(
        `ALTER TABLE "order_attachments" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;`
      );
      await this.prisma.$executeRawUnsafe(
        `ALTER TABLE "item_attachments" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;`
      );
    } catch (err) {
      this.logger.error('Failed to ensure version column on attachment tables:', err);
    }
  }

  private canBypassDeptFilter(user: any): boolean {
    return BYPASS_ROLES.includes(user.role) || !user.departmentId;
  }

  private canAssignWoodSupervisor(user?: any): boolean {
    if (!user) return false;
    if (['ADMIN', 'PRODUCTION_MANAGER'].includes(user.role)) return true;
    const perms: string[] = user.permissions || [];
    return perms.includes('ORDERS_ASSIGN_WOOD_SUPERVISOR');
  }

  async create(dto: CreateOrderDto, userId: string, tenantId: string, user?: any) {
    if (dto.woodPanelSupervisorId && !this.canAssignWoodSupervisor(user)) {
      throw new ForbiddenException('You do not have permission to assign Wood Panel Supervisor.');
    }
    // Check unique order number per tenant
    const existing = await this.prisma.productionOrder.findFirst({
      where: { tenantId, orderNumber: dto.orderNumber },
    });
    if (existing) {
      throw new BadRequestException(`Order number ${dto.orderNumber} already exists`);
    }

    const order = await this.prisma.productionOrder.create({
      data: {
        tenantId,
        orderNumber: dto.orderNumber,
        clientName: dto.clientName,
        salesRep: dto.salesRep,
        quoteNumber: dto.quoteNumber,
        orderDate: new Date(dto.orderDate),
        dueDate: new Date(dto.dueDate),
        isOriginalDueDate: dto.isOriginalDueDate ?? false,
        priority: dto.priority || 'MEDIUM',
        status: 'DRAFT',
        notes: dto.notes,
        locationUrl: dto.locationUrl,
        city: dto.city,
        woodPanelSupervisorId: dto.woodPanelSupervisorId,
        createdById: userId,
      },
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
        woodPanelSupervisor: { select: { id: true, name: true, email: true } },
        _count: { select: { items: true, attachments: true } },
      },
    });

    // Auto-save client name for autocomplete
    await this.suggestionsService.upsert(tenantId, 'CLIENT_NAME', dto.clientName);

    return order;
  }

  async findAll(dto: ListOrdersDto, tenantId: string, user?: any) {
    const { page = 1, limit = 20, sortBy = 'createdAt', sortOrder = 'desc', search, status, priority, clientName } = dto;
    const skip = (page - 1) * limit;

    const where: any = { tenantId };
    if (status) {
      where.status = Array.isArray(status) ? { in: status } : status;
    }
    if (priority) {
      where.priority = Array.isArray(priority) ? { in: priority } : priority;
    }
    if (clientName) where.clientName = { contains: clientName, mode: 'insensitive' };
    if (search) {
      where.OR = [
        { orderNumber: { contains: search, mode: 'insensitive' } },
        { clientName: { contains: search, mode: 'insensitive' } },
      ];
    }

    // -- ITEM-LEVEL VISIBILITY & DRAFT PROTECTION --
    if (user && !this.canBypassDeptFilter(user)) {
      where.AND = [
        ...(where.AND || []),
        {
          OR: [
            { createdById: user.id },
            {
              status: { not: 'DRAFT' },
              items: {
                some: {
                  workflowSteps: {
                    some: { workflowStep: { departmentId: user.departmentId } },
                  },
                },
              },
            },
          ],
        },
      ];
    }

    // For orderNumber sorting, we need numeric sort (not string sort where "999" > "1000")
    if (sortBy === 'orderNumber') {
      // Use raw query for proper numeric ordering with pagination
      const direction = sortOrder === 'desc' ? 'DESC' : 'ASC';
      const statusFilter = where.status
        ? (typeof where.status === 'object' && where.status.in
          ? `AND "status" IN (${where.status.in.map((s: string) => `'${s}'`).join(',')})`
          : `AND "status" = '${where.status}'`)
        : '';
      const priorityFilter = where.priority
        ? (typeof where.priority === 'object' && where.priority.in
          ? `AND "priority" IN (${where.priority.in.map((s: string) => `'${s}'`).join(',')})`
          : `AND "priority" = '${where.priority}'`)
        : '';
      const searchFilter = search
        ? `AND ("orderNumber" ILIKE '%${search.replace(/'/g, "''")}%' OR "clientName" ILIKE '%${search.replace(/'/g, "''")}%')`
        : '';

      const ids: Array<{ id: string }> = await this.prisma.$queryRawUnsafe(`
        SELECT "id" FROM "production_orders"
        WHERE "tenantId" = '${tenantId}' ${statusFilter} ${priorityFilter} ${searchFilter}
        ORDER BY CAST(NULLIF(regexp_replace("orderNumber", '[^0-9]', '', 'g'), '') AS BIGINT) ${direction} NULLS LAST
        LIMIT ${limit} OFFSET ${skip}
      `);

      const orderedIds = ids.map(r => r.id);

      const [orders, total] = await Promise.all([
        this.prisma.productionOrder.findMany({
          where: { id: { in: orderedIds } },
          include: {
            createdBy: { select: { id: true, name: true } },
            woodPanelSupervisor: { select: { id: true, name: true, email: true } },
            _count: { select: { items: true, attachments: true } },
          },
        }),
        this.prisma.productionOrder.count({ where }),
      ]);

      // Re-sort to match the raw query order
      const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));
      orders.sort((a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0));

      const enrichedOrders = await Promise.all(
        orders.map(o => this.enrichOrderWithPreviousStatus(o, tenantId))
      );
      return buildPaginatedResponse(enrichedOrders, total, page, limit);
    }

    const [orders, total] = await Promise.all([
      this.prisma.productionOrder.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: {
          createdBy: { select: { id: true, name: true } },
          woodPanelSupervisor: { select: { id: true, name: true, email: true } },
          amendments: { select: { id: true, status: true, amendmentNumber: true, impactLevel: true, reason: true, createdAt: true }, orderBy: { createdAt: 'desc' } },
          _count: { select: { items: true, attachments: true } },
        },
      }),
      this.prisma.productionOrder.count({ where }),
    ]);

    const enrichedOrders = await Promise.all(
      orders.map(o => this.enrichOrderWithPreviousStatus(o, tenantId))
    );
    return buildPaginatedResponse(enrichedOrders, total, page, limit);
  }

  async findOne(id: string, tenantId: string, user?: any) {
    const order = await this.prisma.productionOrder.findFirst({
      where: { id, tenantId },
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
        woodPanelSupervisor: { select: { id: true, name: true, email: true } },
        amendments: { select: { id: true, status: true, amendmentNumber: true, impactLevel: true, reason: true, createdAt: true }, orderBy: { createdAt: 'desc' } },
        items: {
          orderBy: [{ sortOrder: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
          include: {
            subProcesses: true,
            workflowSteps: {
              include: { workflowStep: { include: { department: true } } },
              orderBy: { sequenceOrder: 'asc' },
            },
          },
        },
      },
    });
    if (!order) throw new NotFoundException('Order not found');

    // Ensure clean sequential sortLabel and sortOrder for active items (1..N)
    let seq = 1;
    for (const item of order.items) {
      if (!(item.notes || '').includes('[AMENDED → replaced')) {
        item.sortOrder = seq;
        item.sortLabel = String(seq);
        seq++;
      }
    }

    // -- ITEM-LEVEL VISIBILITY & DRAFT PROTECTION --
    if (user && !this.canBypassDeptFilter(user) && order.createdById !== user.id) {
      if (order.status === 'DRAFT') {
        throw new NotFoundException('Order not found or access denied (Draft status)');
      }
      order.items = order.items.filter((item) =>
        item.workflowSteps.some(
          (ws) => ws.workflowStep?.departmentId === user.departmentId,
        ),
      );
    }

    return this.enrichOrderWithPreviousStatus(order, tenantId);
  }

  async update(id: string, dto: UpdateOrderDto, userId: string, tenantId: string, user?: any) {
    // Nice #12: Pass user for department-scoped access checks
    const order = await this.findOne(id, tenantId, user);

    // Validate status transition
    if (dto.status && dto.status !== order.status) {
      let allowed: OrderStatus[];
      if (order.status === 'CANCELLED' || order.status === 'COMPLETED') {
        const prev = await this.getPreviousStatus(id, tenantId);
        allowed = [prev];
      } else {
        allowed = STATUS_TRANSITIONS[order.status as OrderStatus];
      }

      if (!allowed.includes(dto.status as OrderStatus)) {
        throw new BadRequestException(
          `Cannot transition from ${order.status} to ${dto.status}. Allowed: ${allowed.join(', ')}`,
        );
      }
    }

    if (dto.woodPanelSupervisorId !== undefined && !this.canAssignWoodSupervisor(user)) {
      throw new ForbiddenException('You do not have permission to assign Wood Panel Supervisor.');
    }

    if (order.status === 'DRAFT' && dto.status === 'CONFIRMED') {
      const availability = await this.inventoryService.checkMaterialAvailability(id, tenantId);
      if (availability.status === 'SHORTAGE') {
        throw new BadRequestException({
          message: 'Order cannot be confirmed because materials are unavailable',
          shortages: availability.shortages,
        });
      }
    }

    const updated = await this.prisma.productionOrder.update({
      where: { id },
      data: {
        ...(dto.clientName && { clientName: dto.clientName }),
        ...(dto.salesRep !== undefined && { salesRep: dto.salesRep }),
        ...(dto.quoteNumber !== undefined && { quoteNumber: dto.quoteNumber }),
        ...(dto.dueDate && { dueDate: new Date(dto.dueDate) }),
        ...(dto.isOriginalDueDate !== undefined && { isOriginalDueDate: dto.isOriginalDueDate }),
        ...(dto.priority && { priority: dto.priority }),
        ...(dto.status && { status: dto.status }),
        ...(dto.notes !== undefined && { notes: dto.notes }),
        ...(dto.locationUrl !== undefined && { locationUrl: dto.locationUrl }),
        ...(dto.city !== undefined && { city: dto.city }),
        ...(dto.woodPanelSupervisorId !== undefined && { woodPanelSupervisorId: dto.woodPanelSupervisorId || null }),
        ...(dto.delayReason !== undefined && { delayReason: dto.delayReason }),
        ...(dto.completedAt !== undefined && { completedAt: dto.completedAt ? new Date(dto.completedAt) : null }),
        ...(dto.status === 'COMPLETED' && order.status !== 'COMPLETED' && !dto.completedAt && { completedAt: new Date() }),
        ...(dto.status && dto.status !== 'COMPLETED' && order.status === 'COMPLETED' && { completedAt: null }),
      },
      include: {
        createdBy: { select: { id: true, name: true } },
        woodPanelSupervisor: { select: { id: true, name: true, email: true } },
        _count: { select: { items: true, attachments: true } },
      },
    });

    // Handle deferred assignment push for DRAFT -> CONFIRMED
    if (order.status === 'DRAFT' && dto.status === 'CONFIRMED') {
      await this.inventoryService.reserveMaterialsForOrder(id, tenantId);
      await this.dispatchDeferredWorkflowAlerts(id, tenantId);
    }

    // Nice #9: ON_HOLD propagation — pause/resume all active steps
    if (dto.status === 'ON_HOLD' && order.status !== 'ON_HOLD') {
      await this.workflowsService.pauseStepsForOrder(id, tenantId);
    }
    if (order.status === 'ON_HOLD' && dto.status === 'IN_PROGRESS') {
      await this.workflowsService.resumeStepsForOrder(id, tenantId);
    }

    // Write purely detailed AuditLog for the ORDER
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId,
        action: 'UPDATE' as any,
        entity: 'ORDER',
        orderId: id,
        entityId: id,
        oldValue: {
          clientName: order.clientName,
          salesRep: (order as any).salesRep,
          quoteNumber: (order as any).quoteNumber,
          dueDate: order.dueDate,
          priority: order.priority,
          status: order.status,
          notes: order.notes,
        } as any,
        newValue: dto as any,
      },
    });

    return updated;
  }

  async updateWoodPanelSupervisor(
    id: string,
    woodPanelSupervisorId: string | null,
    userId: string,
    tenantId: string,
    user?: any,
  ) {
    const order = await this.findOne(id, tenantId, user);

    if (!this.canAssignWoodSupervisor(user)) {
      throw new ForbiddenException('You do not have permission to assign Wood Panel Supervisor.');
    }

    const updated = await this.prisma.productionOrder.update({
      where: { id },
      data: { woodPanelSupervisorId: woodPanelSupervisorId || null },
      include: {
        createdBy: { select: { id: true, name: true } },
        woodPanelSupervisor: { select: { id: true, name: true, email: true } },
        _count: { select: { items: true, attachments: true } },
      },
    });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId,
        action: 'UPDATE' as any,
        entity: 'ORDER',
        orderId: id,
        entityId: id,
        oldValue: { woodPanelSupervisorId: (order as any)?.woodPanelSupervisor?.id ?? null } as any,
        newValue: { woodPanelSupervisorId: woodPanelSupervisorId || null } as any,
      },
    });

    return updated;
  }

  async findLogs(orderId: string, itemId: string | undefined, tenantId: string) {
    const where: any = { orderId, tenantId };
    if (itemId) {
      where.entityId = itemId;
    }
    return this.prisma.auditLog.findMany({
      where,
      include: { user: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async remove(id: string, tenantId: string, userId?: string) {
    const order = await this.findOne(id, tenantId);

    // Important #4: Proper cancellation with workflow cleanup
    // Cancel all active workflow steps
    await this.prisma.itemWorkflowStep.updateMany({
      where: {
        item: { orderId: id },
        status: { in: ['WAIT_TO_PROCESS', 'ACKNOWLEDGED', 'IN_PROGRESS', 'QUEUED', 'PENDING'] as StepStatus[] },
      },
      data: { status: 'SKIPPED' as StepStatus, customStatus: 'ORDER_CANCELLED' },
    });

    // Cancel all in-progress sub-processes
    await this.prisma.itemSubProcess.updateMany({
      where: {
        item: { orderId: id },
        status: { in: ['PENDING', 'IN_PROGRESS', 'ON_HOLD'] },
      },
      data: { status: 'COMPLETED', completedAt: new Date() },
    });

    // Clear currentStepId on all items
    await this.prisma.item.updateMany({
      where: { orderId: id },
      data: { currentStepId: null },
    });

    // Set order to CANCELLED
    await this.prisma.productionOrder.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });

    // Audit log
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: userId || null,
        action: 'STATUS_CHANGE' as any,
        entity: 'ORDER',
        orderId: id,
        entityId: id,
        oldValue: { status: order.status } as any,
        newValue: { status: 'CANCELLED' } as any,
      },
    });

    return { message: 'Order cancelled with all active workflows cleaned up' };
  }

  private async getPreviousStatus(orderId: string, tenantId: string): Promise<OrderStatus> {
    const lastLog = await this.prisma.auditLog.findFirst({
      where: {
        orderId,
        tenantId,
        entity: 'ORDER',
        OR: [
          { action: 'STATUS_CHANGE' },
          { action: 'UPDATE' },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });

    if (lastLog && lastLog.oldValue) {
      const oldVal = lastLog.oldValue as any;
      if (oldVal.status && oldVal.status !== 'CANCELLED' && oldVal.status !== 'COMPLETED') {
        return oldVal.status as OrderStatus;
      }
    }

    return 'IN_PROGRESS';
  }

  private async enrichOrderWithPreviousStatus(order: any, tenantId: string) {
    if (!order) return order;
    if (order.status === 'CANCELLED' || order.status === 'COMPLETED') {
      order.previousStatus = await this.getPreviousStatus(order.id, tenantId);
    } else {
      order.previousStatus = null;
    }

    const amendments = order.amendments || await this.prisma.orderAmendment.findMany({
      where: { orderId: order.id, tenantId },
      select: { id: true, status: true, amendmentNumber: true, impactLevel: true, reason: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });

    const appliedCount = (amendments || []).filter((a: any) => a.status === 'APPLIED' || a.status === 'APPROVED').length;
    const version = 1 + appliedCount;
    const hasPending = (amendments || []).some((a: any) => a.status === 'PENDING');

    order.version = version;
    order.versionLabel = `v${version}.0`;
    order.isAmended = appliedCount > 0;
    order.hasPendingAmendment = hasPending;
    order.amendmentsCount = (amendments || []).length;
    order.latestAmendment = (amendments || [])[0] || null;

    return order;
  }

  async listWoodPanelSupervisors(tenantId: string) {
    return this.prisma.user.findMany({
      where: {
        tenantId,
        isActive: true,
        role: Role.SUPERVISOR,
        department: { type: DepartmentType.WOOD_PANELS },
      },
      select: { id: true, name: true, email: true },
      orderBy: { name: 'asc' },
    });
  }

  // Helper method: Unleash deferred alerts when order formally exits DRAFT state
  private async dispatchDeferredWorkflowAlerts(orderId: string, tenantId: string) {
    const orderItems = await this.prisma.item.findMany({
      where: { orderId, tenantId },
      include: {
        workflowSteps: {
          where: { status: 'WAIT_TO_PROCESS' },
          include: { workflowStep: { select: { departmentId: true, name: true } } }
        }
      }
    });

    const order = await this.prisma.productionOrder.findUnique({ where: { id: orderId } });

    for (const item of orderItems) {
      if (!item.workflowSteps || item.workflowSteps.length === 0) continue;

      const specs = [
        item.material,
        `Qty: ${item.quantity}`,
        item.length ? (item.height ? `${item.length}x${item.width}x${item.height}x${item.thickness}mm` : `${item.length}x${item.width}x${item.thickness}mm`) : null,
        item.color || null,
      ].filter(Boolean).join(' - ');

      for (const step of item.workflowSteps) {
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
  }

  // ── Order Attachments ──────────────────────────────────────

  async getAttachments(orderId: string) {
    const order = await this.prisma.productionOrder.findUnique({ where: { id: orderId } });
    if (!order) return [];

    try {
      const attachments = await this.prisma.orderAttachment.findMany({
        where: { orderId },
        include: {
          uploader: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
      });

      return (attachments || []).map((att) => {
        const cleanName = sanitizeUploadedFileName(att.fileName);
        return {
          ...att,
          fileName: cleanName,
          version: att.version || 1,
          versionLabel: `v${att.version || 1}.0`,
        };
      });
    } catch (err: any) {
      if (err?.message?.includes('version') || err?.message?.includes('column')) {
        await this.prisma.$executeRawUnsafe(
          `ALTER TABLE "order_attachments" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;`
        ).catch(() => {});
        const fallback = await this.prisma.orderAttachment.findMany({
          where: { orderId },
          include: { uploader: { select: { id: true, name: true } } },
          orderBy: { createdAt: 'desc' },
        }).catch(() => []);
        return (fallback || []).map((att: any) => {
          const cleanName = sanitizeUploadedFileName(att.fileName);
          return {
            ...att,
            fileName: cleanName,
            version: att.version || 1,
            versionLabel: `v${att.version || 1}.0`,
          };
        });
      }
      return [];
    }
  }

  async addAttachment(
    orderId: string,
    fileData: { fileName: string; filePath: string; fileSize: number; mimeType: string; version?: number },
    userId?: string,
    user?: any,
  ) {
    const order = await this.prisma.productionOrder.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('Order not found');

    // Self-heal table schema if version column is missing in PostgreSQL
    await this.prisma.$executeRawUnsafe(
      `ALTER TABLE "order_attachments" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;`
    ).catch(() => {});

    const rawUserId = user?.id || user?.sub || userId || order.createdById;
    let validUserId: string | undefined = undefined;
    if (rawUserId) {
      const userExists = await this.prisma.user.findUnique({ where: { id: rawUserId }, select: { id: true } });
      if (userExists) validUserId = userExists.id;
    }
    if (!validUserId) validUserId = order.createdById;

    let targetVersion = fileData.version;
    if (!targetVersion || isNaN(targetVersion)) {
      const appliedCount = await this.prisma.orderAmendment.count({
        where: { orderId, status: { in: ['APPLIED', 'APPROVED'] } },
      });
      targetVersion = 1 + appliedCount;
    }

    const attachment = await this.prisma.orderAttachment.create({
      data: {
        orderId,
        fileName: fileData.fileName,
        filePath: fileData.filePath,
        fileSize: fileData.fileSize,
        mimeType: fileData.mimeType,
        uploadedBy: validUserId,
        version: targetVersion,
      },
      include: {
        uploader: { select: { id: true, name: true } },
      },
    });

    if (validUserId) {
      await this.prisma.auditLog.create({
        data: {
          tenantId: order.tenantId,
          userId: validUserId,
          action: 'UPDATE' as any,
          entity: 'ORDER',
          orderId,
          entityId: orderId,
          oldValue: undefined,
          newValue: { event: 'UPLOAD_ATTACHMENT', fileName: fileData.fileName } as any,
        },
      }).catch(() => {});
    }

    return attachment;
  }

  async removeAttachment(orderId: string, attachmentId: string) {
    const attachment = await this.prisma.orderAttachment.findFirst({
      where: { id: attachmentId, orderId },
    });

    if (!attachment) {
      throw new NotFoundException('Attachment not found');
    }

    // Try to delete physical file
    try {
      const fs = require('fs');
      const path = require('path');
      const fullPath = path.join(process.cwd(), attachment.filePath);
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
    } catch (e) {
      this.logger.error(`Failed to delete physical file: ${(e as Error).message}`);
    }

    await this.prisma.orderAttachment.delete({
      where: { id: attachmentId }
    });

    return { success: true };
  }

  async getAttachmentPreview(orderId: string, attachmentId: string) {
    const attachment = await this.prisma.orderAttachment.findFirst({
      where: { id: attachmentId, orderId },
    });

    if (!attachment) {
      throw new NotFoundException('Attachment not found');
    }

    try {
      const fs = require('fs');
      const path = require('path');
      const fullPath = path.join(process.cwd(), attachment.filePath);
      
      if (!fs.existsSync(fullPath)) {
        throw new NotFoundException('Physical file not found');
      }

      const fileBuffer = fs.readFileSync(fullPath);
      const base64 = fileBuffer.toString('base64');
      const dataUrl = `data:${attachment.mimeType};base64,${base64}`;

      return { dataUrl, mimeType: attachment.mimeType, fileName: sanitizeUploadedFileName(attachment.fileName) };
    } catch (e) {
      this.logger.error(`Failed to read physical file: ${(e as Error).message}`);
      throw new NotFoundException('Failed to read file preview');
    }
  }

  async completeAll(orderId: string, tenantId: string, userId: string, delayReason?: string, delayDepartment?: string) {
    const order = await this.prisma.productionOrder.findFirst({
      where: { id: orderId, tenantId },
      include: {
        items: {
          include: {
            workflowSteps: true,
          },
        },
      },
    });
    if (!order) throw new NotFoundException('Order not found');

    const now = new Date();

    // Mark all workflow steps as COMPLETED
    for (const item of order.items) {
      for (const step of item.workflowSteps) {
        if (step.status !== StepStatus.COMPLETED) {
          await this.prisma.itemWorkflowStep.update({
            where: { id: step.id },
            data: {
              status: StepStatus.COMPLETED,
              endTime: now,
              startTime: step.startTime || now,
              completedQty: step.totalQty || item.quantity || 1,
            },
          });
        }
      }

      // Clear currentStepId — item is fully done
      await this.prisma.item.update({
        where: { id: item.id },
        data: { currentStepId: null },
      });
    }

    // Set order status to COMPLETED
    const updated = await this.prisma.productionOrder.update({
      where: { id: orderId },
      data: { 
        status: 'COMPLETED',
        completedAt: new Date(),
        ...(delayReason && delayReason.trim() ? { delayReason: delayReason.trim() } : {}),
        ...(delayDepartment && delayDepartment.trim() ? { delayDepartment: delayDepartment.trim() } : {}),
      },
    });

    // Stage 1 — Book WIP → COGS when running in WIP accounting mode.
    // No-op when wipMode=DIRECT_COGS (cost already landed at issue time).
    await this.productionAccounting.postWipToCogsTransfer({
      tenantId,
      orderId,
      orderNumber: order.orderNumber,
    });

    // Emit real-time update
    this.tracking.emitOrderCompleted({
      tenantId,
      orderId,
      orderNumber: order.orderNumber,
    });
    this.logger.log(`Order ${order.orderNumber} force-completed by user ${userId}`);

    return updated;
  }

  async updateDepartmentProgress(
    orderId: string,
    tenantId: string,
    userId: string,
    body: {
      deptUpdates?: Array<{ deptType: string; status: 'COMPLETED' | 'IN_PROGRESS' | 'ON_HOLD' | 'PENDING' }>;
      itemStepUpdates?: Array<{ stepId: string; status: 'COMPLETED' | 'IN_PROGRESS' | 'ON_HOLD' | 'PENDING' }>;
      delayDepartment?: string;
      delayReason?: string;
    },
  ) {
    const order = await this.prisma.productionOrder.findFirst({
      where: { id: orderId, tenantId },
      include: {
        items: {
          include: {
            workflowSteps: {
              include: { workflowStep: { include: { department: true } } },
            },
          },
        },
      },
    });
    if (!order) throw new NotFoundException('Order not found');

    const now = new Date();

    // 1. Process individual step updates if provided
    if (body.itemStepUpdates && body.itemStepUpdates.length > 0) {
      for (const update of body.itemStepUpdates) {
        const stepStatus = update.status as StepStatus;
        await this.prisma.itemWorkflowStep.update({
          where: { id: update.stepId },
          data: {
            status: stepStatus,
            ...(stepStatus === 'COMPLETED'
              ? { endTime: now, startTime: now }
              : stepStatus === 'IN_PROGRESS'
              ? { startTime: now, endTime: null }
              : stepStatus === 'PENDING'
              ? { startTime: null, endTime: null, completedQty: 0 }
              : {}),
          },
        });
      }
    }

    // 2. Process bulk department updates across order items
    if (body.deptUpdates && body.deptUpdates.length > 0) {
      for (const deptUpdate of body.deptUpdates) {
        const targetType = deptUpdate.deptType;
        const targetStatus = deptUpdate.status as StepStatus;

        for (const item of order.items) {
          const matchingSteps = item.workflowSteps.filter((ws) => {
            const dtype = ws.workflowStep?.department?.type;
            if (targetType === 'CARPENTRY') {
              return dtype === 'CARPENTRY' || dtype === 'WOOD_PAINTING';
            }
            if (targetType === 'METAL') {
              return dtype === 'METAL_FABRICATION' || dtype === 'METAL_PAINTING';
            }
            return dtype === targetType;
          });

          for (const step of matchingSteps) {
            await this.prisma.itemWorkflowStep.update({
              where: { id: step.id },
              data: {
                status: targetStatus,
                ...(targetStatus === 'COMPLETED'
                  ? {
                      endTime: now,
                      startTime: step.startTime || now,
                      completedQty: step.totalQty || item.quantity || 1,
                    }
                  : targetStatus === 'IN_PROGRESS'
                  ? { startTime: step.startTime || now, endTime: null }
                  : targetStatus === 'PENDING'
                  ? { startTime: null, endTime: null, completedQty: 0 }
                  : {}),
              },
            });
          }
        }
      }
    }

    // 3. Update delayDepartment or delayReason if provided
    const orderDataUpdates: any = {};
    if (body.delayDepartment !== undefined) {
      orderDataUpdates.delayDepartment = body.delayDepartment?.trim() || null;
    }
    if (body.delayReason !== undefined) {
      orderDataUpdates.delayReason = body.delayReason?.trim() || null;
    }
    if (Object.keys(orderDataUpdates).length > 0) {
      await this.prisma.productionOrder.update({
        where: { id: orderId },
        data: orderDataUpdates,
      });
    }

    this.logger.log(`Department progress updated for order ${order.orderNumber} by user ${userId}`);
    return this.findOne(orderId, tenantId);
  }

  async exportExcel(
    tenantId: string,
    range: string | undefined,
    itemComments: Record<string, string>,
    user?: any,
    departmentId?: string,
    includeItems?: boolean,
    exportStatuses?: boolean,
    startDate?: string,
    endDate?: string,
    dateField: 'dueDate' | 'orderDate' | 'updatedAt' = 'dueDate',
  ): Promise<Buffer> {
    const where: any = { tenantId };

    // Fetch tenant operations settings to get custom excelStatusDropdowns
    const appSetting = await this.prisma.appSetting.findUnique({
      where: { tenantId },
    });
    const ops = (appSetting?.operations as any) || {};
    const dropdowns = {
      woodPanels: ops.excelStatusDropdowns?.woodPanels || ['لم يبدأ', 'تحت التشغيل', 'مكتمل', 'توقف'],
      carpentry: ops.excelStatusDropdowns?.carpentry || ['لم يبدأ', 'تحت التشغيل', 'مكتمل', 'توقف'],
      upholstery: ops.excelStatusDropdowns?.upholstery || ['لم يبدأ', 'تحت التشغيل', 'مكتمل', 'توقف'],
      metal: ops.excelStatusDropdowns?.metal || ['لم يبدأ', 'تحت التشغيل', 'مكتمل', 'توقف'],
      warehouse: ops.excelStatusDropdowns?.warehouse || ['لم يبدأ', 'تحت التشغيل', 'مكتمل', 'توقف'],
      purchasing: ops.excelStatusDropdowns?.purchasing || ['لم يبدأ', 'تحت التشغيل', 'مكتمل', 'توقف'],
    };

    if (range === 'next10days') {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const next10Days = new Date();
      next10Days.setDate(today.getDate() + 10);
      next10Days.setHours(23, 59, 59, 999);

      where.status = { notIn: ['COMPLETED', 'CANCELLED'] as OrderStatus[] };
      where.dueDate = {
        lte: next10Days,
      };
    } else if (range === 'active') {
      where.status = { notIn: ['COMPLETED', 'CANCELLED'] as OrderStatus[] };
    } else if (range === 'active_no_hold') {
      where.status = { notIn: ['COMPLETED', 'CANCELLED', 'ON_HOLD'] as OrderStatus[] };
    } else if (range === 'on_hold_only' || range === 'on_hold') {
      where.status = 'ON_HOLD' as OrderStatus;
    } else if (range === 'completed') {
      where.status = 'COMPLETED' as OrderStatus;
    } else if (range === 'in_progress') {
      where.status = { in: ['IN_PROGRESS', 'CONFIRMED'] as OrderStatus[] };
    }

    // Apply custom date range if provided
    if (startDate || endDate) {
      const targetField = (dateField === 'orderDate' || dateField === 'updatedAt') ? dateField : 'dueDate';
      where[targetField] = where[targetField] || {};
      if (startDate) {
        const d = new Date(startDate);
        d.setHours(0, 0, 0, 0);
        where[targetField].gte = d;
      }
      if (endDate) {
        const d = new Date(endDate);
        d.setHours(23, 59, 59, 999);
        where[targetField].lte = d;
      }
    }

    // Apply department-level scoping logic for non-admin/non-managers
    if (user && !this.canBypassDeptFilter(user)) {
      where.AND = [
        ...(where.AND || []),
        {
          OR: [
            { createdById: user.id },
            {
              status: { not: 'DRAFT' },
              items: {
                some: {
                  workflowSteps: {
                    some: { workflowStep: { departmentId: user.departmentId } },
                  },
                },
              },
            },
          ],
        },
      ];
    }

    let chosenDept: any = null;
    if (departmentId) {
      chosenDept = await this.prisma.department.findFirst({
        where: { id: departmentId, tenantId },
      });
      if (!chosenDept) {
        throw new NotFoundException('Selected department not found');
      }

      // Filter to only include orders that have items under this department
      where.items = {
        some: {
          workflowSteps: {
            some: {
              workflowStep: {
                departmentId: departmentId,
              },
            },
          },
        },
      };
    }

    const orders = await this.prisma.productionOrder.findMany({
      where,
      orderBy: [
        { dueDate: 'asc' },
        { orderNumber: 'asc' },
      ],
      include: {
        items: {
          include: {
            workflowSteps: {
              include: {
                workflowStep: {
                  include: {
                    department: true,
                  },
                },
              },
              orderBy: { sequenceOrder: 'asc' },
            },
          },
        },
      },
    });

    // In-memory sort: first by dueDate (calendar date only, ascending), then by orderNumber (numerically ascending)
    orders.sort((a, b) => {
      const dateA = a.dueDate ? new Date(a.dueDate) : null;
      const dateB = b.dueDate ? new Date(b.dueDate) : null;

      const timeA = dateA ? new Date(dateA.getFullYear(), dateA.getMonth(), dateA.getDate()).getTime() : 0;
      const timeB = dateB ? new Date(dateB.getFullYear(), dateB.getMonth(), dateB.getDate()).getTime() : 0;

      if (timeA !== timeB) return timeA - timeB;
      return a.orderNumber.localeCompare(b.orderNumber, undefined, { numeric: true });
    });

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('تقرير الطلبات', {
      views: [{ rightToLeft: true, state: 'frozen', xSplit: 0, ySplit: 1 }],
    });

    worksheet.pageSetup = {
      orientation: 'landscape',
      paperSize: 9, // A4
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0, // Auto height
      margins: {
        left: 0.25,
        right: 0.25,
        top: 0.4,
        bottom: 0.4,
        header: 0.2,
        footer: 0.2,
      },
    };

    worksheet.properties.outlineProperties = {
      summaryBelow: false,
      summaryRight: false,
    };



    if (departmentId) {
      let deptColHeader = chosenDept.nameAr || chosenDept.name;
      if (chosenDept.type === 'WOOD_PANELS') {
        deptColHeader = 'المسطحات';
      } else if (chosenDept.type === 'CARPENTRY') {
        deptColHeader = 'النجارة';
      } else if (chosenDept.type === 'UPHOLSTERY') {
        deptColHeader = 'التنجيد';
      } else if (chosenDept.type === 'METAL_FABRICATION' || chosenDept.type === 'METAL_PAINTING') {
        deptColHeader = 'معادن';
      } else if (chosenDept.type === 'WAREHOUSE') {
        deptColHeader = 'المستودع';
      } else if (chosenDept.type === 'PURCHASING') {
        deptColHeader = 'المشتريات';
      }

      const deptCols = [
        { header: 'م', key: 'sn', width: 4 },
        { header: 'العميل', key: 'clientName', width: 16 },
        { header: 'اسم المندوب', key: 'salesRep', width: 16 },
        { header: 'التعاقد', key: 'orderDate', width: 10 },
        { header: 'التسليم', key: 'dueDate', width: 10 },
        { header: range === 'completed' ? 'الفارق (أيام)' : 'المتبقي', key: 'remainingTime', width: range === 'completed' ? 12 : 8 },
        { header: 'أمر شغل', key: 'orderNumber', width: 10 },
        { header: deptColHeader, key: 'deptComment', width: 25 },
      ];
      if (range === 'completed') {
        deptCols.push(
          { header: 'الفعلي', key: 'actualCompletion', width: 12 },
          { header: 'سبب التأخير', key: 'delayReason', width: 26 },
          { header: 'القسم المتسبب بالتأخير', key: 'delayDepartment', width: 22 },
        );
      }
      worksheet.columns = deptCols;
    } else {
      const allCols = [
        { header: 'م', key: 'sn', width: 4 },
        { header: 'العميل', key: 'clientName', width: 16 },
        { header: 'اسم المندوب', key: 'salesRep', width: 16 },
        { header: 'التعاقد', key: 'orderDate', width: 10 },
        { header: 'التسليم', key: 'dueDate', width: 10 },
        { header: range === 'completed' ? 'الفارق (أيام)' : 'المتبقي', key: 'remainingTime', width: range === 'completed' ? 12 : 8 },
        { header: 'أمر شغل', key: 'orderNumber', width: 10 },
        { header: 'المسطحات', key: 'woodPanels', width: 14 },
        { header: 'النجارة', key: 'carpentry', width: 14 },
        { header: 'التنجيد', key: 'upholstery', width: 14 },
        { header: 'معادن', key: 'metal', width: 14 },
        { header: 'المستودع', key: 'warehouse', width: 14 },
        { header: 'المشتريات', key: 'purchasing', width: 14 },
        { header: 'زجاج', key: 'glass', width: 14 },
      ];
      if (range === 'completed') {
        allCols.push(
          { header: 'الفعلي', key: 'actualCompletion', width: 12 },
          { header: 'سبب التأخير', key: 'delayReason', width: 26 },
          { header: 'القسم المتسبب بالتأخير', key: 'delayDepartment', width: 22 },
        );
      }
      worksheet.columns = allCols;
    }

    // Format Header Row
    const headerRow = worksheet.getRow(1);
    headerRow.height = 32;
    headerRow.eachCell((cell) => {
      cell.font = {
        name: 'Tahoma',
        size: 11,
        bold: true,
        color: { argb: 'FFFFFFFF' },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF1F4E78' },
      };
      cell.alignment = {
        horizontal: 'center',
        vertical: 'middle',
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFD3D3D3' } },
        left: { style: 'thin', color: { argb: 'FFD3D3D3' } },
        bottom: { style: 'thin', color: { argb: 'FFD3D3D3' } },
        right: { style: 'thin', color: { argb: 'FFD3D3D3' } },
      };
    });

    const translateMaterial = (mat: string): string => {
      switch (mat) {
        case 'WOOD': return 'خشب';
        case 'METAL': return 'معدن';
        case 'UPHOLSTERY': return 'تنجيد';
        case 'ACCESSORIES': return 'إكسسوارات';
        case 'MIXED': return 'مختلط';
        case 'WAREHOUSE': return 'مستودع';
        case 'PAINTING': return 'دهان';
        case 'PURCHASING': return 'مشتريات';
        default: return mat || '';
      }
    };

    const getDeptStatusForItem = (item: any, deptType: string) => {
      let step: any;
      if (deptType === 'CARPENTRY') {
        step = item.workflowSteps?.find((ws: any) =>
          ['CARPENTRY', 'WOOD_PAINTING'].includes(ws.workflowStep?.department?.type)
        );
      } else if (deptType === 'METAL') {
        step = item.workflowSteps?.find((ws: any) =>
          ['METAL_FABRICATION', 'METAL_PAINTING'].includes(ws.workflowStep?.department?.type)
        );
      } else {
        step = item.workflowSteps?.find((ws: any) =>
          ws.workflowStep?.department?.type === deptType
        );
      }

      if (!step) return '';

      switch (step.status) {
        case 'COMPLETED':
          return 'مكتمل';
        case 'IN_PROGRESS':
        case 'ACKNOWLEDGED':
          return 'تحت التشغيل';
        case 'ON_HOLD':
          return 'توقف';
        case 'WAIT_TO_PROCESS':
        case 'QUEUED':
        case 'PENDING':
        default:
          return 'لم يبدأ';
      }
    };

    const getOrderDeptStatus = (order: any, deptType: string): string => {
      const steps: any[] = [];
      for (const item of order.items || []) {
        let s: any;
        if (deptType === 'CARPENTRY') {
          s = item.workflowSteps?.find((ws: any) =>
            ['CARPENTRY', 'WOOD_PAINTING'].includes(ws.workflowStep?.department?.type)
          );
        } else if (deptType === 'METAL') {
          s = item.workflowSteps?.find((ws: any) =>
            ['METAL_FABRICATION', 'METAL_PAINTING'].includes(ws.workflowStep?.department?.type)
          );
        } else {
          s = item.workflowSteps?.find((ws: any) =>
            ws.workflowStep?.department?.type === deptType
          );
        }
        if (s) steps.push(s);
      }

      if (steps.length === 0) return '—';

      if (steps.every((s) => s.status === 'COMPLETED' || s.status === 'SKIPPED')) {
        return 'مكتمل';
      }
      if (steps.some((s) => s.status === 'ON_HOLD')) {
        return 'توقف';
      }
      if (steps.some((s) => ['IN_PROGRESS', 'ACKNOWLEDGED'].includes(s.status) || (s.completedQty || 0) > 0)) {
        return 'تحت التشغيل';
      }
      return 'لم يبدأ';
    };

    const isGlassItem = (item: any) => {
      const textToSearch = [
        item.productName,
        item.normalizedName,
        item.notes,
        item.rawImportText
      ].filter(Boolean).join(' ').toLowerCase();
      return textToSearch.includes('glass') || textToSearch.includes('زجاج');
    };

    interface RowMetadata {
      rowNumber: number;
      isChild: boolean;
      order: any;
      item?: any;
    }
    const rowsMetadata: Record<number, RowMetadata> = {};

    let sn = 1;
    for (const order of orders) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const isOrderCompleted = order.status === 'COMPLETED' || range === 'completed';
      const completedDate = isOrderCompleted
        ? (order.completedAt ? new Date(order.completedAt) : (order.updatedAt ? new Date(order.updatedAt) : null))
        : null;

      // For completed orders, compare dueDate against the actual completion date.
      // For active orders, compare dueDate against today.
      const compareDate = (isOrderCompleted && completedDate) ? new Date(completedDate) : today;
      compareDate.setHours(0, 0, 0, 0);

      // If isOriginalDueDate is false (checkbox left empty), the system dueDate has 2 days deducted for internal buffer.
      // So the real original contract date is dueDate + 2 days!
      const effectiveDue = new Date(order.dueDate);
      if (!order.isOriginalDueDate) {
        effectiveDue.setDate(effectiveDue.getDate() + 2);
      }
      effectiveDue.setHours(0, 0, 0, 0);

      const diffTime = effectiveDue.getTime() - compareDate.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      const remainingTimeVal = (isOrderCompleted && diffDays > 0) ? `+${diffDays}` : diffDays;

      const orderDateStr = order.orderDate
        ? `${new Date(order.orderDate).getDate()}/${new Date(order.orderDate).getMonth() + 1}/${new Date(order.orderDate).getFullYear()}`
        : '-';
      const dueDateStr = effectiveDue
        ? `${effectiveDue.getDate()}/${effectiveDue.getMonth() + 1}/${effectiveDue.getFullYear()}`
        : '-';

      // Check if any items contain "glass" or "زجاج"
      const glassItemsList = order.items.filter((item: any) => isGlassItem(item));
      const glassValue = glassItemsList.map((item: any) => item.productName).join(', ');

      const isOnHold = order.status === 'ON_HOLD';
      let actualCompletionStr = '';
      let delayReasonVal = '';
      let delayDeptVal = '';
      if (range === 'completed') {
        if (completedDate) {
          actualCompletionStr = `${completedDate.getDate()}/${completedDate.getMonth() + 1}/${completedDate.getFullYear()}`;
        }
        if (order.delayReason && order.delayReason.trim()) {
          delayReasonVal = order.delayReason.trim();
        } else if (diffDays < 0) {
          delayReasonVal = 'متأخر (بدون سبب مسجل)';
        } else {
          delayReasonVal = 'في الموعد المحدد';
        }

        if (order.delayDepartment && order.delayDepartment.trim()) {
          delayDeptVal = order.delayDepartment.trim();
        } else if (diffDays < 0) {
          delayDeptVal = 'غير محدد';
        } else {
          delayDeptVal = '—';
        }
      }

      const orderNumDisplay = isOnHold ? `⚠️ ${order.orderNumber} (توقف)` : order.orderNumber;

      const rowData = departmentId
        ? {
            sn,
            clientName: order.clientName,
            salesRep: order.salesRep || '-',
            orderDate: orderDateStr,
            dueDate: dueDateStr,
            remainingTime: remainingTimeVal,
            orderNumber: orderNumDisplay,
            deptComment: exportStatuses !== false ? getOrderDeptStatus(order, chosenDept.type) : '',
            ...(range === 'completed'
              ? { actualCompletion: actualCompletionStr, delayReason: delayReasonVal, delayDepartment: delayDeptVal }
              : {}),
          }
        : {
            sn,
            clientName: order.clientName,
            salesRep: order.salesRep || '-',
            orderDate: orderDateStr,
            dueDate: dueDateStr,
            remainingTime: remainingTimeVal,
            orderNumber: orderNumDisplay,
            woodPanels: exportStatuses !== false ? getOrderDeptStatus(order, 'WOOD_PANELS') : '',
            carpentry: exportStatuses !== false ? getOrderDeptStatus(order, 'CARPENTRY') : '',
            upholstery: exportStatuses !== false ? getOrderDeptStatus(order, 'UPHOLSTERY') : '',
            metal: exportStatuses !== false ? getOrderDeptStatus(order, 'METAL') : '',
            warehouse: exportStatuses !== false ? getOrderDeptStatus(order, 'WAREHOUSE') : '',
            purchasing: exportStatuses !== false ? getOrderDeptStatus(order, 'PURCHASING') : '',
            glass: '', // Keep glass empty so user can select their follow-up status from dropdown
            ...(range === 'completed'
              ? { actualCompletion: actualCompletionStr, delayReason: delayReasonVal, delayDepartment: delayDeptVal }
              : {}),
          };

      const row = worksheet.addRow(rowData);
      const parentRowNum = row.number;
      rowsMetadata[parentRowNum] = {
        rowNumber: parentRowNum,
        isChild: false,
        order,
      };

      if (departmentId) {
        let deptDropdown: string[] = [];
        if (chosenDept.type === 'WOOD_PANELS') {
          deptDropdown = dropdowns.woodPanels;
        } else if (chosenDept.type === 'CARPENTRY') {
          deptDropdown = dropdowns.carpentry;
        } else if (chosenDept.type === 'UPHOLSTERY') {
          deptDropdown = dropdowns.upholstery;
        } else if (chosenDept.type === 'METAL_FABRICATION' || chosenDept.type === 'METAL_PAINTING') {
          deptDropdown = dropdowns.metal;
        } else if (chosenDept.type === 'WAREHOUSE') {
          deptDropdown = dropdowns.warehouse;
        } else if (chosenDept.type === 'PURCHASING') {
          deptDropdown = dropdowns.purchasing;
        }

        if (deptDropdown && deptDropdown.length > 0) {
          const deptCell = row.getCell(8);
          deptCell.dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: [`"${deptDropdown.join(',')}"`],
          };
        }
      } else {
        if (dropdowns.woodPanels && dropdowns.woodPanels.length > 0) {
          row.getCell(8).dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: [`"${dropdowns.woodPanels.join(',')}"`],
          };
        }
        if (dropdowns.carpentry && dropdowns.carpentry.length > 0) {
          row.getCell(9).dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: [`"${dropdowns.carpentry.join(',')}"`],
          };
        }
        if (dropdowns.upholstery && dropdowns.upholstery.length > 0) {
          row.getCell(10).dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: [`"${dropdowns.upholstery.join(',')}"`],
          };
        }
        if (dropdowns.metal && dropdowns.metal.length > 0) {
          row.getCell(11).dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: [`"${dropdowns.metal.join(',')}"`],
          };
        }
        if (dropdowns.warehouse && dropdowns.warehouse.length > 0) {
          row.getCell(12).dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: [`"${dropdowns.warehouse.join(',')}"`],
          };
        }
        if (dropdowns.purchasing && dropdowns.purchasing.length > 0) {
          row.getCell(13).dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: [`"${dropdowns.purchasing.join(',')}"`],
          };
        }

        // Handle Glass column dropdown and notes if glass items exist
        if (glassValue) {
          row.getCell(14).dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: [`"${(dropdowns.purchasing || ['لم يبدأ', 'تحت التشغيل', 'مكتمل', 'توقف']).join(',')}"`],
          };
          row.getCell(14).note = glassValue;
        }
      }

      // Add collapsible detail rows for items
      if (includeItems) {
        order.items.forEach((item: any, itemIdx: number) => {
          const dims = [item.length, item.width, item.height].filter(Boolean).join('x');
          const specs = [dims, item.thickness ? `${item.thickness}mm` : null].filter(Boolean).join(' - ');

          const itemRowData = departmentId
            ? {
                sn: `${sn}.${itemIdx + 1}`,
                clientName: `↳ ${item.productName}`,
                salesRep: '',
                orderDate: specs || '',
                dueDate: translateMaterial(item.material),
                remainingTime: item.quantity,
                orderNumber: item.color || '',
                deptComment: exportStatuses ? getDeptStatusForItem(item, chosenDept.type) : '',
                ...(range === 'completed' ? { actualCompletion: '', delayReason: '', delayDepartment: '' } : {}),
              }
            : {
                sn: `${sn}.${itemIdx + 1}`,
                clientName: `↳ ${item.productName}`,
                salesRep: '',
                orderDate: specs || '',
                dueDate: translateMaterial(item.material),
                remainingTime: item.quantity,
                orderNumber: item.color || '',
                woodPanels: exportStatuses ? getDeptStatusForItem(item, 'WOOD_PANELS') : '',
                carpentry: exportStatuses ? getDeptStatusForItem(item, 'CARPENTRY') : '',
                upholstery: exportStatuses ? getDeptStatusForItem(item, 'UPHOLSTERY') : '',
                metal: exportStatuses ? getDeptStatusForItem(item, 'METAL') : '',
                warehouse: exportStatuses ? getDeptStatusForItem(item, 'WAREHOUSE') : '',
                purchasing: exportStatuses ? getDeptStatusForItem(item, 'PURCHASING') : '',
                glass: (exportStatuses && isGlassItem(item)) ? (itemComments[item.id] || '') : '',
                ...(range === 'completed' ? { actualCompletion: '', delayReason: '', delayDepartment: '' } : {}),
              };

          const childRow = worksheet.addRow(itemRowData);
          childRow.outlineLevel = 1;
          childRow.hidden = true; // Folded by default
          const childRowNum = childRow.number;

          rowsMetadata[childRowNum] = {
            rowNumber: childRowNum,
            isChild: true,
            order,
            item,
          };

          // Data Validation on child row if it has the workflow steps
          if (departmentId) {
            const hasWork = getDeptStatusForItem(item, chosenDept.type) !== '';
            let deptDropdown: string[] = [];
            if (chosenDept.type === 'WOOD_PANELS') deptDropdown = dropdowns.woodPanels;
            else if (chosenDept.type === 'CARPENTRY') deptDropdown = dropdowns.carpentry;
            else if (chosenDept.type === 'UPHOLSTERY') deptDropdown = dropdowns.upholstery;
            else if (chosenDept.type === 'METAL_FABRICATION' || chosenDept.type === 'METAL_PAINTING') deptDropdown = dropdowns.metal;
            else if (chosenDept.type === 'WAREHOUSE') deptDropdown = dropdowns.warehouse;
            else if (chosenDept.type === 'PURCHASING') deptDropdown = dropdowns.purchasing;

            if (hasWork && deptDropdown && deptDropdown.length > 0) {
              childRow.getCell(8).dataValidation = {
                type: 'list',
                allowBlank: true,
                formulae: [`"${deptDropdown.join(',')}"`],
              };
            }
          } else {
            if (getDeptStatusForItem(item, 'WOOD_PANELS') !== '' && dropdowns.woodPanels?.length > 0) {
              childRow.getCell(8).dataValidation = { type: 'list', allowBlank: true, formulae: [`"${dropdowns.woodPanels.join(',')}"`] };
            }
            if (getDeptStatusForItem(item, 'CARPENTRY') !== '' && dropdowns.carpentry?.length > 0) {
              childRow.getCell(9).dataValidation = { type: 'list', allowBlank: true, formulae: [`"${dropdowns.carpentry.join(',')}"`] };
            }
            if (getDeptStatusForItem(item, 'UPHOLSTERY') !== '' && dropdowns.upholstery?.length > 0) {
              childRow.getCell(10).dataValidation = { type: 'list', allowBlank: true, formulae: [`"${dropdowns.upholstery.join(',')}"`] };
            }
            if (getDeptStatusForItem(item, 'METAL') !== '' && dropdowns.metal?.length > 0) {
              childRow.getCell(11).dataValidation = { type: 'list', allowBlank: true, formulae: [`"${dropdowns.metal.join(',')}"`] };
            }
            if (getDeptStatusForItem(item, 'WAREHOUSE') !== '' && dropdowns.warehouse?.length > 0) {
              childRow.getCell(12).dataValidation = { type: 'list', allowBlank: true, formulae: [`"${dropdowns.warehouse.join(',')}"`] };
            }
            if (getDeptStatusForItem(item, 'PURCHASING') !== '' && dropdowns.purchasing?.length > 0) {
              childRow.getCell(13).dataValidation = { type: 'list', allowBlank: true, formulae: [`"${dropdowns.purchasing.join(',')}"`] };
            }
            if (isGlassItem(item)) {
              childRow.getCell(14).dataValidation = {
                type: 'list',
                allowBlank: true,
                formulae: [`"${(dropdowns.purchasing || ['لم يبدأ', 'تحت التشغيل', 'مكتمل', 'توقف']).join(',')}"`],
              };
            }
          }
        });
      }

      sn++;
    }

    // Apply styles to all data cells
    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;

      const meta = rowsMetadata[rowNumber];
      if (!meta) return;

      const isChildRow = meta.isChild;
      const isOnHold = meta.order?.status === 'ON_HOLD';
      row.height = isChildRow ? 20 : 24;

      row.eachCell((cell, colNumber) => {
        cell.font = {
          name: 'Tahoma',
          size: isChildRow ? 9 : 10,
          bold: isOnHold && !isChildRow,
          color: isOnHold
            ? (isChildRow ? { argb: 'FFB45309' } : { argb: 'FF9C6500' })
            : (isChildRow ? { argb: 'FF595959' } : undefined),
        };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFD9D9D9' } },
          left: { style: 'thin', color: { argb: 'FFD9D9D9' } },
          bottom: { style: 'thin', color: { argb: 'FFD9D9D9' } },
          right: { style: 'thin', color: { argb: 'FFD9D9D9' } },
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: 'right',
        };

        const isCenterCol = [1, 4, 5, 6, 7].includes(colNumber) ||
          (range === 'completed' && ((departmentId && [9, 11].includes(colNumber)) || (!departmentId && [15, 17].includes(colNumber))));
        if (isCenterCol) {
          cell.alignment = {
            vertical: 'middle',
            horizontal: 'center',
          };
        }

        const isDelayCol = range === 'completed' && ((departmentId && colNumber === 10) || (!departmentId && colNumber === 16));
        if (isDelayCol && cell.value && cell.value !== 'في الموعد المحدد' && cell.value !== '-') {
          cell.font = {
            name: 'Tahoma',
            size: isChildRow ? 9 : 10,
            bold: true,
            color: { argb: 'FFC00000' },
          };
        }

        const isDelayDeptCol = range === 'completed' && ((departmentId && colNumber === 11) || (!departmentId && colNumber === 17));
        if (isDelayDeptCol && cell.value && cell.value !== '—' && cell.value !== '-') {
          cell.font = {
            name: 'Tahoma',
            size: isChildRow ? 9 : 10,
            bold: true,
            color: { argb: 'FFC00000' },
          };
        }

        if (isOnHold) {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: isChildRow ? { argb: 'FFFFF8E1' } : { argb: 'FFFFEB9C' },
          };
        } else if (isChildRow && colNumber <= 7) {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFF9F9F9' },
          };
        }

        if (colNumber === 6 && !isChildRow && cell.value !== undefined && cell.value !== null && cell.value !== '') {
          const val = Number(String(cell.value).replace('+', ''));
          if (!isNaN(val)) {
            if (range === 'completed') {
              if (val < 0) {
                cell.fill = {
                  type: 'pattern',
                  pattern: 'solid',
                  fgColor: { argb: 'FFC00000' },
                };
                cell.font = {
                  name: 'Tahoma',
                  size: 10,
                  bold: true,
                  color: { argb: 'FFFFFFFF' },
                };
              } else {
                cell.fill = {
                  type: 'pattern',
                  pattern: 'solid',
                  fgColor: { argb: 'FFC6EFCE' },
                };
                cell.font = {
                  name: 'Tahoma',
                  size: 10,
                  bold: true,
                  color: { argb: 'FF006100' },
                };
              }
            } else {
              // Active orders (المتبقي):
              // val <= 0: overdue and zero days left -> Red
              // 1 <= val <= 3: 1 to 3 days -> Yellow
              // val > 3: over 3 days -> Green
              if (val <= 0) {
                cell.fill = {
                  type: 'pattern',
                  pattern: 'solid',
                  fgColor: { argb: 'FFC00000' },
                };
                cell.font = {
                  name: 'Tahoma',
                  size: 10,
                  bold: true,
                  color: { argb: 'FFFFFFFF' },
                };
              } else if (val <= 3) {
                cell.fill = {
                  type: 'pattern',
                  pattern: 'solid',
                  fgColor: { argb: 'FFFFEB9C' },
                };
                cell.font = {
                  name: 'Tahoma',
                  size: 10,
                  bold: true,
                  color: { argb: 'FF9C6500' },
                };
              } else {
                cell.fill = {
                  type: 'pattern',
                  pattern: 'solid',
                  fgColor: { argb: 'FFC6EFCE' },
                };
                cell.font = {
                  name: 'Tahoma',
                  size: 10,
                  bold: true,
                  color: { argb: 'FF006100' },
                };
              }
            }
          }
        }

        const isYellowCol = departmentId
          ? colNumber === 8
          : [8, 9, 10, 11, 12, 13].includes(colNumber);

        if (isYellowCol) {
          let hasWork = false;

          if (isChildRow) {
            const item = meta.item;
            if (departmentId) {
              if (chosenDept.type === 'WOOD_PANELS') {
                hasWork = item.workflowSteps?.some((step: any) => step.workflowStep?.department?.type === 'WOOD_PANELS');
              } else if (chosenDept.type === 'CARPENTRY') {
                hasWork = item.workflowSteps?.some((step: any) => ['CARPENTRY', 'WOOD_PAINTING'].includes(step.workflowStep?.department?.type));
              } else if (chosenDept.type === 'UPHOLSTERY') {
                hasWork = item.workflowSteps?.some((step: any) => step.workflowStep?.department?.type === 'UPHOLSTERY');
              } else if (chosenDept.type === 'METAL_FABRICATION' || chosenDept.type === 'METAL_PAINTING') {
                hasWork = item.workflowSteps?.some((step: any) => ['METAL_FABRICATION', 'METAL_PAINTING'].includes(step.workflowStep?.department?.type));
              } else if (chosenDept.type === 'WAREHOUSE') {
                hasWork = item.workflowSteps?.some((step: any) => step.workflowStep?.department?.type === 'WAREHOUSE');
              } else if (chosenDept.type === 'PURCHASING') {
                hasWork = item.workflowSteps?.some((step: any) => step.workflowStep?.department?.type === 'PURCHASING');
              }
            } else {
              if (colNumber === 8) {
                hasWork = item.workflowSteps?.some((step: any) => step.workflowStep?.department?.type === 'WOOD_PANELS');
              } else if (colNumber === 9) {
                hasWork = item.workflowSteps?.some((step: any) => ['CARPENTRY', 'WOOD_PAINTING'].includes(step.workflowStep?.department?.type));
              } else if (colNumber === 10) {
                hasWork = item.workflowSteps?.some((step: any) => step.workflowStep?.department?.type === 'UPHOLSTERY');
              } else if (colNumber === 11) {
                hasWork = item.workflowSteps?.some((step: any) => ['METAL_FABRICATION', 'METAL_PAINTING'].includes(step.workflowStep?.department?.type));
              } else if (colNumber === 12) {
                hasWork = item.workflowSteps?.some((step: any) => step.workflowStep?.department?.type === 'WAREHOUSE');
              } else if (colNumber === 13) {
                hasWork = item.workflowSteps?.some((step: any) => step.workflowStep?.department?.type === 'PURCHASING');
              }
            }
          } else {
            const order = meta.order;
            if (departmentId) {
              if (chosenDept.type === 'WOOD_PANELS') {
                hasWork = order.items.some((item: any) =>
                  item.workflowSteps.some((step: any) =>
                    step.workflowStep?.department?.type === 'WOOD_PANELS'
                  )
                );
              } else if (chosenDept.type === 'CARPENTRY') {
                hasWork = order.items.some((item: any) =>
                  item.workflowSteps.some((step: any) =>
                    ['CARPENTRY', 'WOOD_PAINTING'].includes(step.workflowStep?.department?.type)
                  )
                );
              } else if (chosenDept.type === 'UPHOLSTERY') {
                hasWork = order.items.some((item: any) =>
                  item.workflowSteps.some((step: any) =>
                    step.workflowStep?.department?.type === 'UPHOLSTERY'
                  )
                );
              } else if (chosenDept.type === 'METAL_FABRICATION' || chosenDept.type === 'METAL_PAINTING') {
                hasWork = order.items.some((item: any) =>
                  item.workflowSteps.some((step: any) =>
                    ['METAL_FABRICATION', 'METAL_PAINTING'].includes(step.workflowStep?.department?.type)
                  )
                );
              } else if (chosenDept.type === 'WAREHOUSE') {
                hasWork = order.items.some((item: any) =>
                  item.workflowSteps.some((step: any) =>
                    step.workflowStep?.department?.type === 'WAREHOUSE'
                  )
                );
              } else if (chosenDept.type === 'PURCHASING') {
                hasWork = order.items.some((item: any) =>
                  item.workflowSteps.some((step: any) =>
                    step.workflowStep?.department?.type === 'PURCHASING'
                  )
                );
              }
            } else {
              if (colNumber === 8) {
                hasWork = order.items.some((item: any) =>
                  item.workflowSteps.some((step: any) =>
                    step.workflowStep?.department?.type === 'WOOD_PANELS'
                  )
                );
              } else if (colNumber === 9) {
                hasWork = order.items.some((item: any) =>
                  item.workflowSteps.some((step: any) =>
                    ['CARPENTRY', 'WOOD_PAINTING'].includes(step.workflowStep?.department?.type)
                  )
                );
              } else if (colNumber === 10) {
                hasWork = order.items.some((item: any) =>
                  item.workflowSteps.some((step: any) =>
                    step.workflowStep?.department?.type === 'UPHOLSTERY'
                  )
                );
              } else if (colNumber === 11) {
                hasWork = order.items.some((item: any) =>
                  item.workflowSteps.some((step: any) =>
                    ['METAL_FABRICATION', 'METAL_PAINTING'].includes(step.workflowStep?.department?.type)
                  )
                );
              } else if (colNumber === 12) {
                hasWork = order.items.some((item: any) =>
                  item.workflowSteps.some((step: any) =>
                    step.workflowStep?.department?.type === 'WAREHOUSE'
                  )
                );
              } else if (colNumber === 13) {
                hasWork = order.items.some((item: any) =>
                  item.workflowSteps.some((step: any) =>
                    step.workflowStep?.department?.type === 'PURCHASING'
                  )
                );
              }
            }
          }

          const valStr = String(cell.value || '').trim();
          let bgColor = hasWork ? 'FFFFF2CC' : 'FFD9E1F2';
          let textColor = 'FF595959';
          let isBold = false;

          if (valStr === 'مكتمل') {
            bgColor = 'FFE2F0D9'; // Soft green
            textColor = 'FF276A3C'; // Dark green
            isBold = true;
          } else if (valStr === 'تحت التشغيل') {
            bgColor = 'FFDDEBF7'; // Soft blue
            textColor = 'FF1F4E78'; // Dark blue
            isBold = true;
          } else if (valStr === 'توقف') {
            bgColor = 'FFFCE4D6'; // Soft orange/peach
            textColor = 'FFC00000'; // Dark red
            isBold = true;
          } else if (valStr === 'لم يبدأ') {
            bgColor = 'FFFFF2CC'; // Soft yellow
            textColor = 'FF7F6000';
          } else if (valStr === '—' || !hasWork) {
            bgColor = 'FFD9E1F2';
            textColor = 'FF8C8C8C';
          }

          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: bgColor },
          };
          cell.font = {
            name: 'Tahoma',
            size: isChildRow ? 9 : 10,
            bold: isBold,
            color: { argb: textColor },
          };
          cell.alignment = {
            vertical: 'middle',
            horizontal: 'center',
          };
        }

        if (!departmentId && colNumber === 14) {
          const hasGlass = isChildRow
            ? isGlassItem(meta.item)
            : meta.order.items.some((item: any) => isGlassItem(item));

          const bgColor = hasGlass ? 'FFFFF2CC' : 'FFD9E1F2'; // Yellow if glass exists, light blue if no glass

          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: bgColor },
          };
          cell.font = {
            name: 'Tahoma',
            size: isChildRow ? 9 : 10,
            color: { argb: 'FF595959' },
          };
        }
      });
    });


    return (await workbook.xlsx.writeBuffer()) as unknown as Buffer;
  }
}
