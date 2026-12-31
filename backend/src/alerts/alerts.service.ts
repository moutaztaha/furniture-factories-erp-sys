// ============================================================
// Alert Service - Auto-detection + CRUD
// ============================================================

import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AlertsService {
  constructor(private prisma: PrismaService) {}

  // -- Query Alerts ------------------------------------------

  async getAlerts(user: any, params: {
    type?: string;
    severity?: string;
    isRead?: boolean;
    limit?: number;
  } = {}) {
    return this.prisma.alert.findMany({
      where: {
        tenantId: user.tenantId,
        ...(params.type ? { type: params.type as any } : {}),
        ...(params.severity ? { severity: params.severity as any } : {}),
        ...(params.isRead !== undefined ? { isRead: params.isRead } : {}),
        ...((['SUPERVISOR', 'OPERATOR'].includes(user.role) && user.departmentId) 
          ? { 
              OR: [
                { departmentId: null },
                { departmentId: user.departmentId }
              ] 
            } 
          : {}),
        resolvedAt: null,
      },
      include: {
        order: { select: { orderNumber: true, clientName: true } },
        item: { select: { productName: true } },
        machine: { select: { name: true, code: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: params.limit || 50,
    });
  }

  async getUnreadCount(user: any) {
    return this.prisma.alert.count({
      where: { 
        tenantId: user.tenantId, 
        isRead: false, 
        resolvedAt: null,
        ...((['SUPERVISOR', 'OPERATOR'].includes(user.role) && user.departmentId) 
          ? { 
              OR: [
                { departmentId: null },
                { departmentId: user.departmentId }
              ] 
            } 
          : {}),
      },
    });
  }

  async markAsRead(id: string) {
    return this.prisma.alert.update({
      where: { id },
      data: { isRead: true },
    });
  }

  async markAllAsRead(user: any) {
    return this.prisma.alert.updateMany({
      where: { 
        tenantId: user.tenantId, 
        isRead: false,
        ...((['SUPERVISOR', 'OPERATOR'].includes(user.role) && user.departmentId) 
          ? { 
              OR: [
                { departmentId: null },
                { departmentId: user.departmentId }
              ] 
            } 
          : {}),
      },
      data: { isRead: true },
    });
  }

  async resolveAlert(id: string) {
    return this.prisma.alert.update({
      where: { id },
      data: { resolvedAt: new Date(), isRead: true },
    });
  }

  // -- Auto-Detection Engine ---------------------------------

  async runDetection(tenantId: string): Promise<number> {
    let alertsCreated = 0;

    // 1) Overdue orders
    alertsCreated += await this.detectOverdueOrders(tenantId);

    // 2) Orders at risk (due in 2 days, not completed)
    alertsCreated += await this.detectDeadlineRisk(tenantId);

    // 3) Idle stages (items stuck in a step for too long)
    alertsCreated += await this.detectIdleStages(tenantId);

    // 4) Low sheet stock (sheet size below minStock)
    alertsCreated += await this.detectLowSheetStock(tenantId);

    return alertsCreated;
  }

  private async detectLowSheetStock(tenantId: string): Promise<number> {
    // A sheet is "low" when (stockQty - reservedQty) <= minStock AND minStock > 0.
    const sheets = await this.prisma.materialSheetSize.findMany({
      where: { tenantId, minStock: { gt: 0 } },
      include: { material: true },
    });
    let created = 0;
    for (const sheet of sheets) {
      const effective = Number(sheet.stockQty || 0) - Number(sheet.reservedQty || 0);
      if (effective > Number(sheet.minStock)) continue;
      // De-dupe on (material, sheet) for today: skip if we already raised one.
      const existing = await this.prisma.alert.findFirst({
        where: {
          tenantId,
          type: 'LOW_STOCK' as any,
          resolvedAt: null,
          message: { contains: sheet.id },
        },
      });
      if (existing) continue;
      await this.prisma.alert.create({
        data: {
          tenantId,
          type: 'LOW_STOCK' as any,
          severity: effective <= 0 ? 'CRITICAL' : 'WARNING',
          title: `Low sheet stock: ${sheet.material?.name || ''} ${sheet.widthCm}×${sheet.heightCm} cm`,
          message: `${sheet.material?.name || ''} sheet ${sheet.widthCm}×${sheet.heightCm} cm has ${effective} available (min ${sheet.minStock}). Sheet-size ID: ${sheet.id}`,
        },
      });
      created++;
    }
    return created;
  }

  private async detectOverdueOrders(tenantId: string): Promise<number> {
    const candidateOrders = await this.prisma.productionOrder.findMany({
      where: {
        tenantId,
        status: { in: ['CONFIRMED', 'IN_PROGRESS'] },
      },
    });

    const now = new Date();
    const overdueOrders = candidateOrders.filter((order) => {
      const effectiveDue = new Date(order.dueDate);
      if (!order.isOriginalDueDate) {
        effectiveDue.setDate(effectiveDue.getDate() + 2);
      }
      return effectiveDue < now;
    });

    let count = 0;
    for (const order of overdueOrders) {
      const existing = await this.prisma.alert.findFirst({
        where: {
          tenantId,
          orderId: order.id,
          type: 'DELAY_RISK',
          resolvedAt: null,
        },
      });

      if (!existing) {
        await this.prisma.alert.create({
          data: {
            tenantId,
            type: 'DELAY_RISK',
            severity: 'CRITICAL',
            title: `Order ${order.orderNumber} is overdue`,
            message: `Client: ${order.clientName}. Due: ${order.dueDate.toLocaleDateString()}. Status: ${order.status}`,
            orderId: order.id,
          },
        });
        count++;
      }
    }
    return count;
  }

  private async detectDeadlineRisk(tenantId: string): Promise<number> {
    const twoDaysFromNow = new Date();
    twoDaysFromNow.setDate(twoDaysFromNow.getDate() + 2);

    const candidateOrders = await this.prisma.productionOrder.findMany({
      where: {
        tenantId,
        status: { in: ['DRAFT', 'CONFIRMED', 'IN_PROGRESS'] },
      },
      include: {
        items: {
          include: { workflowSteps: true },
        },
      },
    });

    const now = new Date();
    const atRiskOrders = candidateOrders.filter((order) => {
      const effectiveDue = new Date(order.dueDate);
      if (!order.isOriginalDueDate) {
        effectiveDue.setDate(effectiveDue.getDate() + 2);
      }
      return effectiveDue >= now && effectiveDue <= twoDaysFromNow;
    });

    let count = 0;
    for (const order of atRiskOrders) {
      // Check if significantly incomplete
      const totalSteps = order.items.reduce((s, i) => s + i.workflowSteps.length, 0);
      const completedSteps = order.items.reduce(
        (s, i) => s + i.workflowSteps.filter((ws) => ['COMPLETED', 'SKIPPED'].includes(ws.status)).length,
        0,
      );

      if (totalSteps > 0 && completedSteps / totalSteps < 0.8) {
        const existing = await this.prisma.alert.findFirst({
          where: { tenantId, orderId: order.id, type: 'DEADLINE_RISK', resolvedAt: null },
        });

        if (!existing) {
          await this.prisma.alert.create({
            data: {
              tenantId,
              type: 'DEADLINE_RISK',
              severity: 'WARNING',
              title: `Order ${order.orderNumber} at deadline risk`,
              message: `Due in ${Math.ceil((order.dueDate.getTime() - Date.now()) / 86400000)} days. Progress: ${totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0}%`,
              orderId: order.id,
            },
          });
          count++;
        }
      }
    }
    return count;
  }

  private async detectIdleStages(tenantId: string): Promise<number> {
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);

    const stuckSteps = await this.prisma.itemWorkflowStep.findMany({
      where: {
        status: 'IN_PROGRESS',
        startTime: { lt: twoHoursAgo },
        item: { tenantId },
      },
      include: {
        item: { select: { id: true, productName: true } },
        workflowStep: {
          select: { name: true, estimatedDurationMinutes: true, department: { select: { name: true } } },
        },
      },
    });

    let count = 0;
    for (const step of stuckSteps) {
      const est = step.workflowStep.estimatedDurationMinutes;
      const elapsed = Math.round((Date.now() - step.startTime!.getTime()) / 60000);

      if (elapsed > est * 1.5) {
        const existing = await this.prisma.alert.findFirst({
          where: {
            tenantId,
            itemId: step.item.id,
            type: 'IDLE_STAGE',
            resolvedAt: null,
          },
        });

        if (!existing) {
          await this.prisma.alert.create({
            data: {
              tenantId,
              type: 'IDLE_STAGE',
              severity: elapsed > est * 3 ? 'CRITICAL' : 'WARNING',
              title: `"${step.item.productName}" stuck at ${step.workflowStep.name}`,
              message: `Running for ${elapsed}m (estimated ${est}m) in ${step.workflowStep.department.name}`,
              itemId: step.item.id,
            },
          });
          count++;
        }
      }
    }
    return count;
  }
}
