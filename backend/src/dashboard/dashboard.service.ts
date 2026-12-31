// ============================================================
// Dashboard Service - KPI stats and analytics
// ============================================================

import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

// Roles that bypass department-level filtering
const BYPASS_ROLES = ['ADMIN', 'PRODUCTION_MANAGER'];

@Injectable()
export class DashboardService {
  constructor(private prisma: PrismaService) {}

  private canBypassDeptFilter(user: any): boolean {
    if (!user) return true;
    return BYPASS_ROLES.includes(user.role) || !user.departmentId;
  }

  async getStats(tenantId: string, user?: any) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const isDeptScoped = user && !this.canBypassDeptFilter(user);
    const deptId = user?.departmentId;

    // Department-scoped step filters
    const deptStepFilter = isDeptScoped
      ? { workflowStep: { departmentId: deptId } }
      : {};

    // Department-scoped order filter - only count orders that have items assigned to user's dept
    const deptOrderFilter = isDeptScoped
      ? { items: { some: { workflowSteps: { some: { workflowStep: { departmentId: deptId } } } } } }
      : {};

    const [
      activeOrders,
      completedOrders,
      totalItems,
      activeSteps,
      completedToday,
      overdueOrders,
      ordersDueThisWeek,
    ] = await Promise.all([
      this.prisma.productionOrder.count({
        where: { tenantId, status: { in: ['CONFIRMED', 'IN_PROGRESS'] }, ...deptOrderFilter },
      }),
      this.prisma.productionOrder.count({
        where: { tenantId, status: 'COMPLETED', ...deptOrderFilter },
      }),
      isDeptScoped
        ? this.prisma.item.count({
            where: {
              tenantId,
              workflowSteps: { some: { workflowStep: { departmentId: deptId } } },
            },
          })
        : this.prisma.item.count({ where: { tenantId } }),
      this.prisma.itemWorkflowStep.count({
        where: { status: 'IN_PROGRESS', item: { tenantId }, ...deptStepFilter },
      }),
      this.prisma.itemWorkflowStep.count({
        where: {
          status: 'COMPLETED',
          endTime: { gte: today, lt: tomorrow },
          item: { tenantId },
          ...deptStepFilter,
        },
      }),
      this.prisma.productionOrder.count({
        where: {
          tenantId,
          status: { in: ['CONFIRMED', 'IN_PROGRESS'] },
          OR: [
            { isOriginalDueDate: true, dueDate: { lt: today } },
            { isOriginalDueDate: false, dueDate: { lt: new Date(today.getTime() - 2 * 24 * 60 * 60 * 1000) } },
          ],
          ...deptOrderFilter,
        },
      }),
      this.prisma.productionOrder.count({
        where: {
          tenantId,
          status: { notIn: ['COMPLETED', 'CANCELLED'] },
          dueDate: {
            gte: today,
            lt: new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000),
          },
          ...deptOrderFilter,
        },
      }),
    ]);

    return {
      activeOrders,
      completedOrders,
      totalItems,
      activeSteps,
      completedToday,
      overdueOrders,
      ordersDueThisWeek,
      ...(isDeptScoped ? { departmentScoped: true, departmentId: deptId } : {}),
    };
  }

  async getRiskOverview(tenantId: string, user?: any) {
    const now = new Date();
    const isDeptScoped = user && !this.canBypassDeptFilter(user);
    const deptId = user?.departmentId;

    const deptOrderFilter = isDeptScoped
      ? { items: { some: { workflowSteps: { some: { workflowStep: { departmentId: deptId } } } } } }
      : {};

    const orders = await this.prisma.productionOrder.findMany({
      where: {
        tenantId,
        status: { notIn: ['COMPLETED', 'CANCELLED'] },
        ...deptOrderFilter,
      },
      include: {
        items: {
          include: {
            workflowSteps: {
              include: {
                workflowStep: {
                  select: { id: true, name: true, departmentId: true },
                },
              },
            },
          },
        },
      },
      orderBy: { dueDate: 'asc' },
      take: 50,
    });

    const assessedOrders = orders
      .map((order) => {
        const relevantSteps = order.items.flatMap((item) =>
          item.workflowSteps.filter((step) => !isDeptScoped || step.workflowStep.departmentId === deptId),
        );

        const totalSteps = relevantSteps.length;
        const completedSteps = relevantSteps.filter((step) => ['COMPLETED', 'SKIPPED'].includes(step.status)).length;
        const delayedSteps = relevantSteps.filter((step) => step.status === 'DELAYED').length;
        const activeSteps = relevantSteps.filter((step) => ['ACKNOWLEDGED', 'IN_PROGRESS'].includes(step.status)).length;
        const pendingSteps = relevantSteps.filter((step) => ['PENDING', 'WAIT_TO_PROCESS'].includes(step.status)).length;

        const progressPct = totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;
        const effectiveDueDate = new Date(order.dueDate);
        if (!order.isOriginalDueDate) {
          effectiveDueDate.setDate(effectiveDueDate.getDate() + 2);
        }
        const msUntilDue = effectiveDueDate.getTime() - now.getTime();
        const daysUntilDue = Math.ceil(msUntilDue / (24 * 60 * 60 * 1000));

        const totalWindowMs = Math.max(effectiveDueDate.getTime() - order.orderDate.getTime(), 1);
        const elapsedWindowMs = Math.min(Math.max(now.getTime() - order.orderDate.getTime(), 0), totalWindowMs);
        const elapsedPct = Math.round((elapsedWindowMs / totalWindowMs) * 100);
        const behindSchedulePct = Math.max(0, elapsedPct - progressPct);

        let riskScore = 0;
        const reasons: string[] = [];

        if (daysUntilDue < 0) {
          riskScore += 100;
          reasons.push('Past due date');
        } else if (daysUntilDue <= 1) {
          riskScore += 30;
          reasons.push('Due within 24 hours');
        } else if (daysUntilDue <= 3) {
          riskScore += 20;
          reasons.push('Due within 3 days');
        } else if (daysUntilDue <= 7) {
          riskScore += 10;
        }

        if (delayedSteps > 0) {
          riskScore += 20 + delayedSteps * 5;
          reasons.push(`${delayedSteps} delayed step${delayedSteps === 1 ? '' : 's'}`);
        }

        if (behindSchedulePct > 0) {
          riskScore += Math.min(30, Math.round(behindSchedulePct / 2));
          reasons.push(`${behindSchedulePct}% behind schedule`);
        }

        if (progressPct === 0 && totalSteps > 0) {
          riskScore += 15;
          reasons.push('No completed steps yet');
        }

        const riskLevel = riskScore >= 80 ? 'HIGH' : riskScore >= 40 ? 'MEDIUM' : 'LOW';

        return {
          orderId: order.id,
          orderNumber: order.orderNumber,
          clientName: order.clientName,
          priority: order.priority,
          dueDate: order.dueDate,
          progressPct,
          totalSteps,
          completedSteps,
          activeSteps,
          pendingSteps,
          delayedSteps,
          daysUntilDue,
          behindSchedulePct,
          riskScore,
          riskLevel,
          reasons: reasons.slice(0, 3),
        };
      })
      .sort((a, b) => {
        if (b.riskScore !== a.riskScore) return b.riskScore - a.riskScore;
        return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
      });

    const summary = assessedOrders.reduce(
      (acc, order) => {
        acc.total++;
        acc[order.riskLevel.toLowerCase() as 'low' | 'medium' | 'high']++;
        return acc;
      },
      { total: 0, low: 0, medium: 0, high: 0 },
    );

    return {
      generatedAt: now,
      summary,
      orders: assessedOrders.slice(0, 8),
      ...(isDeptScoped ? { departmentScoped: true, departmentId: deptId } : {}),
    };
  }

  async getTimingInsights(tenantId: string, user?: any) {
    const now = new Date();
    const since = new Date(now);
    since.setDate(since.getDate() - 30);

    const isDeptScoped = user && !this.canBypassDeptFilter(user);
    const deptId = user?.departmentId;
    const deptStepFilter = isDeptScoped ? { workflowStep: { departmentId: deptId } } : {};

    const [recentCompletedSteps, staleReadySteps, delayedSteps] = await Promise.all([
      this.prisma.itemWorkflowStep.findMany({
        where: {
          item: { tenantId },
          status: 'COMPLETED',
          endTime: { gte: since },
          ...deptStepFilter,
        },
        include: {
          item: {
            select: {
              quantity: true,
              productName: true,
              order: { select: { orderNumber: true } },
            },
          },
          workflowStep: {
            include: { department: { select: { id: true, name: true } } },
          },
        },
        orderBy: { endTime: 'desc' },
        take: 300,
      }),
      this.prisma.itemWorkflowStep.findMany({
        where: {
          item: { tenantId },
          status: { in: ['WAIT_TO_PROCESS', 'ACKNOWLEDGED'] },
          ...deptStepFilter,
        },
        include: {
          item: {
            select: {
              productName: true,
              order: { select: { orderNumber: true, priority: true } },
            },
          },
          workflowStep: {
            include: { department: { select: { id: true, name: true } } },
          },
        },
        orderBy: { createdAt: 'asc' },
        take: 12,
      }),
      this.prisma.itemWorkflowStep.findMany({
        where: {
          item: { tenantId },
          status: 'DELAYED',
          ...deptStepFilter,
        },
        include: {
          workflowStep: {
            include: { department: { select: { id: true, name: true } } },
          },
        },
      }),
    ]);

    const completedMetrics = recentCompletedSteps.map((step) => {
      const waitTimeMinutes = step.acknowledgedAt && step.startTime
        ? Math.max(0, Math.round((new Date(step.startTime).getTime() - new Date(step.acknowledgedAt).getTime()) / 60000))
        : 0;
      const processTimeMinutes = step.startTime && step.endTime
        ? Math.max(0, Math.round((new Date(step.endTime).getTime() - new Date(step.startTime).getTime()) / 60000))
        : 0;

      return {
        stepId: step.id,
        departmentId: step.workflowStep.department?.id || 'unknown',
        departmentName: step.workflowStep.department?.name || 'Unknown',
        waitTimeMinutes,
        processTimeMinutes,
      };
    });

    const avgWaitMinutes = completedMetrics.length > 0
      ? Math.round(completedMetrics.reduce((sum, m) => sum + m.waitTimeMinutes, 0) / completedMetrics.length)
      : 0;
    const avgProcessMinutes = completedMetrics.length > 0
      ? Math.round(completedMetrics.reduce((sum, m) => sum + m.processTimeMinutes, 0) / completedMetrics.length)
      : 0;

    const deptMap = new Map<string, {
      departmentId: string;
      departmentName: string;
      completedSteps: number;
      delayedSteps: number;
      totalWaitMinutes: number;
      totalProcessMinutes: number;
    }>();

    completedMetrics.forEach((metric) => {
      const existing = deptMap.get(metric.departmentId) || {
        departmentId: metric.departmentId,
        departmentName: metric.departmentName,
        completedSteps: 0,
        delayedSteps: 0,
        totalWaitMinutes: 0,
        totalProcessMinutes: 0,
      };

      existing.completedSteps += 1;
      existing.totalWaitMinutes += metric.waitTimeMinutes;
      existing.totalProcessMinutes += metric.processTimeMinutes;
      deptMap.set(metric.departmentId, existing);
    });

    delayedSteps.forEach((step) => {
      const departmentId = step.workflowStep.department?.id || 'unknown';
      const existing = deptMap.get(departmentId) || {
        departmentId,
        departmentName: step.workflowStep.department?.name || 'Unknown',
        completedSteps: 0,
        delayedSteps: 0,
        totalWaitMinutes: 0,
        totalProcessMinutes: 0,
      };
      existing.delayedSteps += 1;
      deptMap.set(departmentId, existing);
    });

    const bottlenecks = Array.from(deptMap.values())
      .map((dept) => ({
        departmentId: dept.departmentId,
        departmentName: dept.departmentName,
        completedSteps: dept.completedSteps,
        delayedSteps: dept.delayedSteps,
        avgWaitMinutes: dept.completedSteps > 0 ? Math.round(dept.totalWaitMinutes / dept.completedSteps) : 0,
        avgProcessMinutes: dept.completedSteps > 0 ? Math.round(dept.totalProcessMinutes / dept.completedSteps) : 0,
      }))
      .sort((a, b) => {
        const aScore = a.avgWaitMinutes + a.delayedSteps * 25;
        const bScore = b.avgWaitMinutes + b.delayedSteps * 25;
        return bScore - aScore;
      })
      .slice(0, 5);

    const staleTasks = staleReadySteps
      .map((step) => {
        const anchorTime = step.acknowledgedAt || step.createdAt;
        const minutesWaiting = Math.max(0, Math.round((now.getTime() - new Date(anchorTime).getTime()) / 60000));
        return {
          stepId: step.id,
          stepName: step.workflowStep.name,
          departmentName: step.workflowStep.department?.name || 'Unknown',
          productName: step.item.productName,
          orderNumber: step.item.order.orderNumber,
          priority: step.item.order.priority,
          status: step.status,
          minutesWaiting,
        };
      })
      .sort((a, b) => b.minutesWaiting - a.minutesWaiting)
      .slice(0, 6);

    return {
      generatedAt: now,
      summary: {
        avgWaitMinutes,
        avgProcessMinutes,
        delayedActiveSteps: delayedSteps.length,
        staleReadySteps: staleTasks.length,
      },
      bottlenecks,
      staleTasks,
      ...(isDeptScoped ? { departmentScoped: true, departmentId: deptId } : {}),
    };
  }
}
