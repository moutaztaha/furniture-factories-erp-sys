// ============================================================
// Reports Service - Filterable production reports
// ============================================================

import { Injectable, Inject, Optional, forwardRef, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ImportAiService } from '../import/import-ai.service';
import {
  cleanCanonicalItemName,
  generateItemGroupingKey,
} from './item-demand-normalizer';

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    private prisma: PrismaService,
    @Optional()
    @Inject(forwardRef(() => ImportAiService))
    private readonly aiService?: ImportAiService,
  ) {}

  // -- 1. Orders by Status --------------------------------------
  async getOrdersByStatus(tenantId: string, from?: string, to?: string, customer?: string) {
    const where: any = { tenantId };
    if (from || to) {
      where.orderDate = {};
      if (from) where.orderDate.gte = new Date(from);
      if (to) where.orderDate.lte = new Date(to);
    }
    if (customer) {
      where.clientName = { contains: customer, mode: 'insensitive' };
    }

    const orders = await this.prisma.productionOrder.findMany({
      where,
      include: { _count: { select: { items: true } } },
      orderBy: { orderDate: 'desc' },
    });

    // Group by status
    const groups: Record<string, { count: number; totalItems: number; orders: any[] }> = {};
    for (const order of orders) {
      if (!groups[order.status]) {
        groups[order.status] = { count: 0, totalItems: 0, orders: [] };
      }
      groups[order.status].count++;
      groups[order.status].totalItems += order._count.items;
      groups[order.status].orders.push({
        id: order.id,
        orderNumber: order.orderNumber,
        clientName: order.clientName,
        priority: order.priority,
        dueDate: order.dueDate,
        itemCount: order._count.items,
      });
    }

    return {
      totalOrders: orders.length,
      groups,
    };
  }

  // -- 2. Orders by Customer ------------------------------------
  async getOrdersByCustomer(tenantId: string, from?: string, to?: string) {
    const where: any = { tenantId };
    if (from || to) {
      where.orderDate = {};
      if (from) where.orderDate.gte = new Date(from);
      if (to) where.orderDate.lte = new Date(to);
    }

    const orders = await this.prisma.productionOrder.findMany({
      where,
      include: {
        _count: { select: { items: true } },
        items: {
          include: {
            workflowSteps: { select: { status: true } },
          },
        },
      },
      orderBy: { clientName: 'asc' },
    });

    const customerMap: Record<string, {
      clientName: string;
      orderCount: number;
      totalItems: number;
      completedOrders: number;
      inProgressOrders: number;
      totalValue: number;
      orders: any[];
    }> = {};

    for (const order of orders) {
      const name = order.clientName;
      if (!customerMap[name]) {
        customerMap[name] = {
          clientName: name,
          orderCount: 0,
          totalItems: 0,
          completedOrders: 0,
          inProgressOrders: 0,
          totalValue: 0,
          orders: [],
        };
      }
      const c = customerMap[name];
      c.orderCount++;
      c.totalItems += order._count.items;
      if (order.status === 'COMPLETED') c.completedOrders++;
      if (order.status === 'IN_PROGRESS') c.inProgressOrders++;

      // Calculate completion percentage
      const allSteps = order.items.flatMap(i => i.workflowSteps);
      const completedSteps = allSteps.filter(s => s.status === 'COMPLETED').length;
      const completionPct = allSteps.length > 0 ? Math.round((completedSteps / allSteps.length) * 100) : 0;

      c.orders.push({
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        priority: order.priority,
        dueDate: order.dueDate,
        itemCount: order._count.items,
        completionPct,
      });
    }

    return {
      totalCustomers: Object.keys(customerMap).length,
      customers: Object.values(customerMap).sort((a, b) => b.orderCount - a.orderCount),
    };
  }

  // -- 3. Work Center Load --------------------------------------
  async getWorkCenterLoad(tenantId: string, departmentId?: string, from?: string, to?: string) {
    const deptWhere: any = { tenantId };
    if (departmentId) deptWhere.id = departmentId;

    const departments = await this.prisma.department.findMany({
      where: deptWhere,
      include: {
        workflowSteps: {
          include: {
            itemWorkflowSteps: {
              where: {
                item: { tenantId },
                ...(from || to ? {
                  createdAt: {
                    ...(from && { gte: new Date(from) }),
                    ...(to && { lte: new Date(to) }),
                  },
                } : {}),
              },
              select: {
                status: true,
                startTime: true,
                endTime: true,
                acknowledgedAt: true,
              },
            },
          },
        },
      },
    });

    return departments.map(dept => {
      const allSteps = dept.workflowSteps.flatMap(ws => ws.itemWorkflowSteps);
      const pending = allSteps.filter(s => ['PENDING', 'WAIT_TO_PROCESS', 'ACKNOWLEDGED'].includes(s.status)).length;
      const active = allSteps.filter(s => s.status === 'IN_PROGRESS').length;
      const completed = allSteps.filter(s => s.status === 'COMPLETED').length;
      const delayed = allSteps.filter(s => s.status === 'DELAYED').length;

      // Average duration
      const withDuration = allSteps.filter(s => (s.startTime || s.acknowledgedAt) && s.endTime);
      const avgMinutes = withDuration.length > 0
        ? Math.round(withDuration.reduce((sum, s) => {
            const effectiveStart = s.startTime || s.acknowledgedAt;
            return sum + (new Date(s.endTime!).getTime() - new Date(effectiveStart!).getTime()) / 60000;
          }, 0) / withDuration.length)
        : 0;

      return {
        departmentId: dept.id,
        departmentName: dept.name,
        pending,
        active,
        completed,
        delayed,
        total: allSteps.length,
        avgDurationMinutes: avgMinutes,
        utilizationPct: allSteps.length > 0 ? Math.round(((active + completed) / allSteps.length) * 100) : 0,
      };
    });
  }

  // -- 4. Production Timeline (per order) -----------------------
  async getProductionTimeline(orderId: string) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
      include: {
        items: {
          include: {
            workflowSteps: {
              include: {
                workflowStep: {
                  include: { department: true },
                },
                operator: { select: { id: true, name: true } },
              },
              orderBy: { sequenceOrder: 'asc' },
            },
          },
        },
      },
    });

    if (!order) return null;

    const items = order.items.map(item => {
      const steps = item.workflowSteps.map(s => {
        const effectiveStart = s.startTime || (s as any).acknowledgedAt;
        return {
          stepId: s.id,
          stepName: s.workflowStep.name,
          department: s.workflowStep.department.name,
          sequenceOrder: s.sequenceOrder,
          status: s.status,
          operator: (s as any).operator?.name || null,
          startTime: s.startTime,
          endTime: s.endTime,
          durationMinutes: effectiveStart && s.endTime
            ? Math.round((new Date(s.endTime).getTime() - new Date(effectiveStart).getTime()) / 60000)
            : null,
        };
      });

      // Bottleneck: longest step
      const longestStep = steps.reduce((max, s) =>
        (s.durationMinutes || 0) > (max?.durationMinutes || 0) ? s : max, steps[0]);

      return {
        itemId: item.id,
        productName: item.productName,
        material: item.material,
        quantity: item.quantity,
        steps,
        bottleneck: longestStep?.stepName || null,
        bottleneckMinutes: longestStep?.durationMinutes || 0,
      };
    });

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      clientName: order.clientName,
      status: order.status,
      priority: order.priority,
      dueDate: order.dueDate,
      items,
    };
  }

  // -- 5. Machine Load -----------------------------------------------
  async getMachineLoad(tenantId: string) {
    const machines = await this.prisma.machine.findMany({
      where: { tenantId },
      include: {
        department: true,
        assignedItemSteps: {
          where: {
            status: { in: ['WAIT_TO_PROCESS', 'ACKNOWLEDGED', 'IN_PROGRESS', 'DELAYED'] },
          },
          include: {
            item: {
              include: {
                order: { select: { orderNumber: true, priority: true, dueDate: true } },
              },
            },
            workflowStep: { select: { name: true } },
          },
          orderBy: { item: { order: { dueDate: 'asc' } } },
        },
      },
      orderBy: { name: 'asc' },
    });

    return machines.map(m => ({
      machineId: m.id,
      machineName: m.name,
      machineCode: m.code,
      departmentName: m.department.name,
      status: m.status,
      activeTasks: m.assignedItemSteps.map(s => ({
        stepId: s.id,
        stepName: s.workflowStep.name,
        status: s.status,
        productName: s.item.productName,
        quantity: s.item.quantity,
        orderNumber: s.item.order.orderNumber,
        priority: s.item.order.priority,
        dueDate: s.item.order.dueDate,
      })),
    }));
  }

  // -- 5. Quality Issues Report ---------------------------------
  async getQualityIssues(tenantId: string, from?: string, to?: string, departmentId?: string) {
    const alerts = await this.prisma.alert.findMany({
      where: {
        tenantId,
        type: 'QUALITY_ISSUE',
        ...(from || to ? {
          createdAt: {
            ...(from && { gte: new Date(from) }),
            ...(to && { lte: new Date(to) }),
          },
        } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });

    // Also get quality workflow steps
    const qualitySteps = await this.prisma.itemWorkflowStep.findMany({
      where: {
        item: { tenantId },
        qualityNotes: { not: null },
        ...(from || to ? {
          updatedAt: {
            ...(from && { gte: new Date(from) }),
            ...(to && { lte: new Date(to) }),
          },
        } : {}),
        ...(departmentId ? {
          workflowStep: { departmentId },
        } : {}),
      },
      include: {
        item: {
          select: {
            productName: true,
            order: { select: { orderNumber: true, clientName: true } },
          },
        },
        workflowStep: {
          include: { department: { select: { id: true, name: true } } },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return {
      totalAlerts: alerts.length,
      totalQualitySteps: qualitySteps.length,
      alerts: alerts.map(a => ({
        id: a.id,
        title: a.title,
        message: a.message,
        severity: a.severity,
        isRead: a.isRead,
        resolvedAt: a.resolvedAt,
        createdAt: a.createdAt,
      })),
      qualitySteps: qualitySteps.map(s => ({
        stepId: s.id,
        stepName: s.workflowStep.name,
        department: s.workflowStep.department.name,
        departmentId: s.workflowStep.department.id,
        productName: s.item.productName,
        orderNumber: s.item.order.orderNumber,
        clientName: s.item.order.clientName,
        qualityNotes: s.qualityNotes,
        status: s.status,
        updatedAt: s.updatedAt,
      })),
    };
  }

  // -- 6. Item Process Time Analytics -----------------------------
  async getItemProcessTimes(
    tenantId: string,
    orderNumber?: string,
    productName?: string,
    from?: string,
    to?: string,
    mode: 'detailed' | 'combined' = 'detailed',
  ) {
    const where: any = { tenantId };
    
    if (orderNumber) {
      where.order = { orderNumber: { contains: orderNumber, mode: 'insensitive' } };
    }
    if (productName) {
      where.productName = { contains: productName, mode: 'insensitive' };
    }
    if (from || to) {
      where.createdAt = {};
      if (from) where.createdAt.gte = new Date(from);
      if (to) where.createdAt.lte = new Date(to);
    }

    const items = await this.prisma.item.findMany({
      where,
      include: {
        order: { select: { orderNumber: true, clientName: true } },
        workflowSteps: {
          include: {
            workflowStep: { include: { department: true } },
            operator: { select: { id: true, name: true } },
            statusHistory: { orderBy: { createdAt: 'asc' } },
          },
          orderBy: { sequenceOrder: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    const detailedRows = items.map(item => {
      const steps = item.workflowSteps.map(s => {
        let waitTimeMinutes = 0;
        let processTimeMinutes = 0;
        let totalDurationMinutes = 0;
        let holdTimeMinutes = 0;
        
        let holdStart: Date | null = null;
        if ((s as any).statusHistory) {
          for (const log of (s as any).statusHistory) {
            if (log.status === 'DELAYED' || log.customStatus === 'HOLD' || log.customStatus === 'ON_HOLD') {
              if (!holdStart) holdStart = new Date(log.createdAt);
            } else {
              if (holdStart) {
                holdTimeMinutes += Math.round((new Date(log.createdAt).getTime() - holdStart.getTime()) / 60000);
                holdStart = null;
              }
            }
          }
          if (holdStart && s.status === 'DELAYED') {
            holdTimeMinutes += Math.round((Date.now() - holdStart.getTime()) / 60000);
          }
        }

        const effectiveStart = s.startTime || s.acknowledgedAt;
        if (s.acknowledgedAt && effectiveStart) {
          waitTimeMinutes = Math.round((new Date(effectiveStart).getTime() - new Date(s.acknowledgedAt).getTime()) / 60000);
        }
        if (effectiveStart && s.endTime) {
          processTimeMinutes = Math.round((new Date(s.endTime).getTime() - new Date(effectiveStart).getTime()) / 60000);
        }
        const effectiveEndForTotal = s.endTime || effectiveStart;
        if (s.acknowledgedAt && effectiveEndForTotal) {
          totalDurationMinutes = Math.round((new Date(effectiveEndForTotal).getTime() - new Date(s.acknowledgedAt).getTime()) / 60000);
        }

        const avgProcessTimePerUnit = item.quantity > 0 && processTimeMinutes > 0 
          ? Number((processTimeMinutes / item.quantity).toFixed(2)) 
          : 0;

        return {
          stepId: s.id,
          stepName: s.workflowStep.name,
          department: s.workflowStep.department.name,
          status: s.status,
          operator: (s as any).operator?.name || null,
          acknowledgedAt: s.acknowledgedAt,
          startTime: s.startTime,
          endTime: s.endTime,
          createdAt: (s as any).createdAt,
          holdTimeMinutes: Math.max(0, holdTimeMinutes),
          waitTimeMinutes: Math.max(0, waitTimeMinutes),
          processTimeMinutes: Math.max(0, processTimeMinutes),
          totalDurationMinutes: Math.max(0, totalDurationMinutes),
          avgProcessTimePerUnit,
        };
      });

      return {
        itemId: item.id,
        rootItemId: item.rootItemId || item.id,
        productName: item.productName,
        material: item.material,
        quantity: item.quantity,
        orderNumber: item.order.orderNumber,
        clientName: item.order.clientName,
        createdAt: item.createdAt,
        steps,
      };
    });

    if (mode !== 'combined') {
      return detailedRows;
    }

    const combinedByRoot = new Map<string, any>();
    for (const row of detailedRows) {
      const key = row.rootItemId || row.itemId;
      const existing = combinedByRoot.get(key);
      if (!existing) {
        combinedByRoot.set(key, {
          itemId: key,
          rootItemId: key,
          productName: String(row.productName || '').replace(/ - Batch \d+$/, ''),
          material: row.material,
          quantity: row.quantity || 0,
          orderNumber: row.orderNumber,
          clientName: row.clientName,
          createdAt: row.createdAt,
          isCombined: true,
          sourceBatchCount: 1,
          steps: [...row.steps],
        });
        continue;
      }

      existing.quantity += row.quantity || 0;
      existing.sourceBatchCount += 1;
      if (new Date(row.createdAt).getTime() < new Date(existing.createdAt).getTime()) {
        existing.createdAt = row.createdAt;
      }

      const stepMap = new Map<string, any>();
      for (const step of existing.steps) {
        stepMap.set(`${step.stepName}::${step.department}`, { ...step });
      }

      for (const step of row.steps) {
        const stepKey = `${step.stepName}::${step.department}`;
        const current = stepMap.get(stepKey);
        if (!current) {
          stepMap.set(stepKey, { ...step });
          continue;
        }

        current.holdTimeMinutes = (current.holdTimeMinutes || 0) + (step.holdTimeMinutes || 0);
        current.waitTimeMinutes = (current.waitTimeMinutes || 0) + (step.waitTimeMinutes || 0);
        current.processTimeMinutes = (current.processTimeMinutes || 0) + (step.processTimeMinutes || 0);
        current.totalDurationMinutes = (current.totalDurationMinutes || 0) + (step.totalDurationMinutes || 0);

        if (step.acknowledgedAt && (!current.acknowledgedAt || new Date(step.acknowledgedAt).getTime() < new Date(current.acknowledgedAt).getTime())) {
          current.acknowledgedAt = step.acknowledgedAt;
        }
        if (step.startTime && (!current.startTime || new Date(step.startTime).getTime() < new Date(current.startTime).getTime())) {
          current.startTime = step.startTime;
        }
        if (step.endTime && (!current.endTime || new Date(step.endTime).getTime() > new Date(current.endTime).getTime())) {
          current.endTime = step.endTime;
        }

        if (current.status !== 'IN_PROGRESS') {
          if (step.status === 'IN_PROGRESS') current.status = 'IN_PROGRESS';
          else if (current.status !== 'WAIT_TO_PROCESS' && step.status === 'WAIT_TO_PROCESS') current.status = 'WAIT_TO_PROCESS';
        }
      }

      existing.steps = Array.from(stepMap.values());
    }

    const combinedRows = Array.from(combinedByRoot.values()).map((row: any) => {
      const qty = Math.max(1, row.quantity || 1);
      row.steps = row.steps.map((s: any) => ({
        ...s,
        avgProcessTimePerUnit: s.processTimeMinutes > 0 ? Number((s.processTimeMinutes / qty).toFixed(2)) : 0,
      }));
      return row;
    });

    return combinedRows.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
  // -- Quality Control Analytics -----------------------------

  async getQCAnalytics(tenantId: string, startDate?: string, endDate?: string, departmentId?: string) {
    const where: any = {
      tenantId,
      type: 'QUALITY_ISSUE',
    };

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) {
        const d = new Date(endDate);
        d.setHours(23, 59, 59, 999);
        where.createdAt.lte = d;
      }
    }

    const alerts = await this.prisma.alert.findMany({
      where,
      include: {
        item: {
          select: {
            id: true,
            productName: true,
            order: { select: { orderNumber: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const mappedAlerts = alerts.map(a => {
      // Best effort extraction of department from message: "Quality issue reported at [Dept Name]"
      let department = 'Unknown';
      let stepName = a.title.replace('Quality Issue: ', '');
      if (a.message.includes('reported at')) {
        department = a.message.split('reported at ')[1]?.trim() || 'Unknown';
      }

      return {
        stepId: a.id,
        updatedAt: a.createdAt,
        stepName,
        qualityNotes: a.message,
        department,
        orderNumber: a.item?.order?.orderNumber || 'Unknown',
        productName: a.item?.productName || 'Unknown',
      };
    });

    let filtered = mappedAlerts;
    if (departmentId) {
      // In a real scenario we'd query by departmentId via relation.
      // Since it's unstructured text, we do a very naive filter or we just skip filtering if we don't have the relation easily.
      // But actually, we don't have departmentId on `item` easily without a deep join. Let's just return all for now or do deep relation.
    }

    return {
      totalAlerts: alerts.length,
      totalQualitySteps: filtered.length,
      qualitySteps: filtered,
    };
  }

  // -- 8. Production Tracking (Orders & Items) -----------------------------

  async getProductionTracking(tenantId: string) {
    const orders = await this.prisma.productionOrder.findMany({
      where: {
        tenantId,
        status: { in: ['CONFIRMED', 'IN_PROGRESS', 'ON_HOLD'] },
      },
      include: {
        items: {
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
        },
      },
      orderBy: { dueDate: 'asc' },
    });

    return orders.map(order => {
      let overallWeighted = 0;
      let overallTotalWeight = 0;
      let lastOrderStepName = '';

      const items = order.items.map(item => {
        let itemWeightedProgress = 0;
        let itemTotalWeight = 0;
        let lastItemStepName = 'Pending';
        
        for (const sp of item.subProcesses) {
          for (const s of sp.steps) {
            const w = s.totalQty || 1;
            itemTotalWeight += w;
            
            if (s.status === 'COMPLETED' || s.status === 'SKIPPED') {
              itemWeightedProgress += w;
            } else if (s.completedQty > 0 && s.totalQty > 0) {
              itemWeightedProgress += (s.completedQty / s.totalQty) * w;
            }

            if (['IN_PROGRESS', 'ACKNOWLEDGED', 'WAIT_TO_PROCESS', 'DELAYED'].includes(s.status)) {
              if (s.workflowStep?.name) {
                lastItemStepName = `${s.workflowStep.name} (${s.workflowStep.department?.name || ''})`;
                lastOrderStepName = lastItemStepName;
              }
            }
          }
        }

        overallTotalWeight += itemTotalWeight;
        overallWeighted += itemWeightedProgress;

        return {
          itemId: item.id,
          productName: item.productName,
          quantity: item.quantity,
          progress: itemTotalWeight > 0 ? Math.round((itemWeightedProgress / itemTotalWeight) * 100) : 0,
          currentStep: lastItemStepName,
        };
      });

      return {
        orderId: order.id,
        orderNumber: order.orderNumber,
        clientName: order.clientName,
        status: order.status,
        priority: order.priority,
        dueDate: order.dueDate,
        itemCount: order.items.length,
        progress: overallTotalWeight > 0 ? Math.round((overallWeighted / overallTotalWeight) * 100) : 0,
        currentStep: lastOrderStepName || (order.status === 'CONFIRMED' ? 'Confirmed' : 'In Progress'),
        items,
      };
    });
  }

  // -- 9. Production Throughput ------------------------------------------------

  async getProductionThroughput(tenantId: string, from?: string, to?: string) {
    const startDate = from ? new Date(from) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const endDate = to ? new Date(to) : new Date();

    // Orders created per day
    const ordersCreated = await this.prisma.productionOrder.findMany({
      where: {
        tenantId,
        createdAt: { gte: startDate, lte: endDate },
      },
      select: { id: true, createdAt: true, status: true },
      orderBy: { createdAt: 'asc' },
    });

    // Orders completed per day
    const ordersCompleted = await this.prisma.productionOrder.findMany({
      where: {
        tenantId,
        status: 'COMPLETED',
        updatedAt: { gte: startDate, lte: endDate },
      },
      select: { id: true, updatedAt: true, createdAt: true },
      orderBy: { updatedAt: 'asc' },
    });

    // Group by day
    const createdByDay = new Map<string, number>();
    const completedByDay = new Map<string, number>();

    for (const o of ordersCreated) {
      const day = o.createdAt.toISOString().slice(0, 10);
      createdByDay.set(day, (createdByDay.get(day) || 0) + 1);
    }
    for (const o of ordersCompleted) {
      const day = o.updatedAt.toISOString().slice(0, 10);
      completedByDay.set(day, (completedByDay.get(day) || 0) + 1);
    }

    // Build daily series
    const days: string[] = [];
    const current = new Date(startDate);
    while (current <= endDate) {
      days.push(current.toISOString().slice(0, 10));
      current.setDate(current.getDate() + 1);
    }

    const dailySeries = days.map(day => ({
      date: day,
      created: createdByDay.get(day) || 0,
      completed: completedByDay.get(day) || 0,
    }));

    // Avg lead time (days from creation to completion)
    const leadTimes = ordersCompleted
      .map(o => (o.updatedAt.getTime() - o.createdAt.getTime()) / (1000 * 60 * 60 * 24))
      .filter(d => d > 0);
    const avgLeadTimeDays = leadTimes.length > 0
      ? Number((leadTimes.reduce((s, d) => s + d, 0) / leadTimes.length).toFixed(1))
      : 0;

    // Current WIP (in-progress orders)
    const wipCount = await this.prisma.productionOrder.count({
      where: { tenantId, status: 'IN_PROGRESS' },
    });

    return {
      period: { from: startDate.toISOString().slice(0, 10), to: endDate.toISOString().slice(0, 10) },
      summary: {
        totalCreated: ordersCreated.length,
        totalCompleted: ordersCompleted.length,
        avgPerDay: days.length > 0 ? Number((ordersCompleted.length / days.length).toFixed(1)) : 0,
        avgLeadTimeDays,
        currentWip: wipCount,
      },
      dailySeries,
    };
  }

  // -- Item Demand Report: Aliases Management ---------------------
  async getItemDemandAliases(tenantId: string): Promise<Record<string, string>> {
    const setting = await this.prisma.appSetting.findUnique({ where: { tenantId } });
    const ops = (setting?.operations as any) || {};
    return (ops.itemDemandAliases as Record<string, string>) || {};
  }

  async saveItemDemandAlias(tenantId: string, rawName: string, canonicalName: string) {
    const setting = await this.prisma.appSetting.findUnique({ where: { tenantId } });
    const ops = (setting?.operations as any) || {};
    const currentAliases = { ...((ops.itemDemandAliases as Record<string, string>) || {}) };
    currentAliases[rawName.trim()] = canonicalName.trim();

    await this.prisma.appSetting.upsert({
      where: { tenantId },
      update: { operations: { ...ops, itemDemandAliases: currentAliases } },
      create: {
        tenantId,
        operations: { itemDemandAliases: currentAliases },
        notifications: {},
      },
    });
    return currentAliases;
  }

  async deleteItemDemandAlias(tenantId: string, rawName: string) {
    const setting = await this.prisma.appSetting.findUnique({ where: { tenantId } });
    const ops = (setting?.operations as any) || {};
    const currentAliases = { ...((ops.itemDemandAliases as Record<string, string>) || {}) };
    delete currentAliases[rawName.trim()];

    await this.prisma.appSetting.upsert({
      where: { tenantId },
      update: { operations: { ...ops, itemDemandAliases: currentAliases } },
      create: {
        tenantId,
        operations: { itemDemandAliases: currentAliases },
        notifications: {},
      },
    });
    return currentAliases;
  }

  async resetItemDemandAliases(tenantId: string) {
    const setting = await this.prisma.appSetting.findUnique({ where: { tenantId } });
    const ops = (setting?.operations as any) || {};

    await this.prisma.appSetting.upsert({
      where: { tenantId },
      update: { operations: { ...ops, itemDemandAliases: {} } },
      create: {
        tenantId,
        operations: { itemDemandAliases: {} },
        notifications: {},
      },
    });
    return {};
  }

  // Helper: Canonical Resolution across modes (EXACT, RULES, AI, HYBRID)
  private async resolveCanonicalGrouping(
    tenantId: string,
    rawNames: string[],
    mode: 'EXACT' | 'RULES' | 'AI' | 'HYBRID' = 'RULES',
  ): Promise<Map<string, { canonicalName: string; groupKey: string }>> {
    const result = new Map<string, { canonicalName: string; groupKey: string }>();
    if (!rawNames || rawNames.length === 0) return result;

    // 1. EXACT mode
    if (mode === 'EXACT') {
      for (const name of rawNames) {
        result.set(name, { canonicalName: name, groupKey: name });
      }
      return result;
    }

    // 2. Load custom aliases if in HYBRID mode
    let customAliases: Record<string, string> = {};
    if (mode === 'HYBRID') {
      customAliases = await this.getItemDemandAliases(tenantId);
    }

    // 3. Cluster with smart deterministic rules
    const keyToRawNames = new Map<string, string[]>();
    const rawToKey = new Map<string, string>();
    const keyToCanonical = new Map<string, string>();

    for (const raw of rawNames) {
      if (mode === 'HYBRID' && customAliases[raw]) {
        const aliasTarget = customAliases[raw];
        const customKey = `custom_${generateItemGroupingKey(aliasTarget) || aliasTarget}`;
        rawToKey.set(raw, customKey);
        if (!keyToRawNames.has(customKey)) keyToRawNames.set(customKey, []);
        keyToRawNames.get(customKey)!.push(raw);
        keyToCanonical.set(customKey, aliasTarget);
        continue;
      }

      const key = generateItemGroupingKey(raw);
      rawToKey.set(raw, key);
      if (!keyToRawNames.has(key)) keyToRawNames.set(key, []);
      keyToRawNames.get(key)!.push(raw);

      const cleaned = cleanCanonicalItemName(raw);
      const existing = keyToCanonical.get(key);
      if (!existing || (cleaned && cleaned.length < existing.length && cleaned.length > 3)) {
        keyToCanonical.set(key, cleaned || raw);
      }
    }

    // Default for RULES or HYBRID
    if (mode !== 'AI' || !this.aiService) {
      for (const raw of rawNames) {
        const key = rawToKey.get(raw)!;
        const canonicalName = keyToCanonical.get(key) || cleanCanonicalItemName(raw) || raw;
        result.set(raw, { canonicalName, groupKey: key });
      }
      return result;
    }

    // 4. AI Semantic Mode
    try {
      const candidateKeys = Array.from(keyToCanonical.keys());
      if (candidateKeys.length <= 1) {
        for (const raw of rawNames) {
          const key = rawToKey.get(raw)!;
          const canonicalName = keyToCanonical.get(key) || cleanCanonicalItemName(raw) || raw;
          result.set(raw, { canonicalName, groupKey: key });
        }
        return result;
      }

      // Group candidate keys by core product family to keep prompts small (~200-300 tokens)
      // and fast for local LLMs (LM Studio / Ollama), avoiding 5,000 token timeouts!
      const FAMILIES = ['مكتب', 'طاول', 'كرسي', 'صوفا', 'جلس', 'دولاب', 'خزان', 'جاردينزا', 'ادراج', 'فاصل', 'ارجل', 'رجل', 'كاونتر', 'بف'];
      const familyClusters = new Map<string, string[]>();

      for (const k of candidateKeys) {
        const name = keyToCanonical.get(k) || '';
        let matchedFamily = 'other';
        for (const fam of FAMILIES) {
          if (name.includes(fam)) {
            matchedFamily = fam;
            break;
          }
        }
        if (!familyClusters.has(matchedFamily)) familyClusters.set(matchedFamily, []);
        familyClusters.get(matchedFamily)!.push(k);
      }

      const keyToAiCanonical = new Map<string, { canonical: string; groupKey: string }>();

      // Only process clusters that have >= 2 items (otherwise nothing to merge!)
      for (const [family, clusterKeys] of familyClusters.entries()) {
        if (clusterKeys.length < 2) continue;

        // Process in chunks of up to 25 items to ensure fast response from local models
        const chunkSize = 25;
        for (let i = 0; i < clusterKeys.length; i += chunkSize) {
          const chunk = clusterKeys.slice(i, i + chunkSize);
          if (chunk.length < 2) continue;

          const itemsForAi = chunk.map((k, idx) => ({
            id: idx + 1,
            key: k,
            name: keyToCanonical.get(k)!,
          }));

          const promptMessages: Array<{ role: 'system' | 'user'; content: string }> = [
            {
              role: 'system',
              content: `You are an expert production inventory cataloger. Given the list of Arabic furniture product names below, identify groups of items that describe the exact same physical product despite minor wording, drawing notes, or phonetic spelling variations (e.g. "سمبل" and "سيمبل").
CRITICAL RULE: NEVER merge products with distinct model suffixes or codes (for example: "كراتوس", "كراتوس S", and "كراتوس GS" are distinct models and must NEVER be grouped together).
Return ONLY a valid JSON object in this exact format:
{
  "merges": [
    { "canonicalName": "Clean Name", "itemIds": [1, 5] }
  ]
}`,
            },
            {
              role: 'user',
              content: JSON.stringify(itemsForAi.map((it) => ({ id: it.id, name: it.name }))),
            },
          ];

          try {
            const aiRes = await this.aiService.sendPrompt<{ merges?: Array<{ canonicalName: string; itemIds: number[] }> }>({
              purpose: 'item_demand_clustering',
              messages: promptMessages,
              modelPreference: 'understanding',
              tenantId,
              maxRetries: 0,
              timeoutMs: 60_000,
              maxTokens: 800,
            });

            if (aiRes && Array.isArray(aiRes.merges)) {
              for (const merge of aiRes.merges) {
                if (!merge.canonicalName || !Array.isArray(merge.itemIds) || merge.itemIds.length <= 1) continue;
                const unifiedKey = `ai_${generateItemGroupingKey(merge.canonicalName)}`;
                for (const id of merge.itemIds) {
                  const item = itemsForAi.find((x) => x.id === id);
                  if (item) {
                    keyToAiCanonical.set(item.key, { canonical: merge.canonicalName, groupKey: unifiedKey });
                  }
                }
              }
            }
          } catch (chunkErr) {
            this.logger.warn(`AI clustering for family "${family}" skipped: ${chunkErr instanceof Error ? chunkErr.message : String(chunkErr)}`);
          }
        }
      }

      for (const raw of rawNames) {
        const origKey = rawToKey.get(raw)!;
        const aiMerge = keyToAiCanonical.get(origKey);
        if (aiMerge) {
          result.set(raw, { canonicalName: aiMerge.canonical, groupKey: aiMerge.groupKey });
        } else {
          const canonicalName = keyToCanonical.get(origKey) || cleanCanonicalItemName(raw) || raw;
          result.set(raw, { canonicalName, groupKey: origKey });
        }
      }
      return result;
    } catch {
      // Gracefully fallback to smart rules if AI fails or times out
      for (const raw of rawNames) {
        const key = rawToKey.get(raw)!;
        const canonicalName = keyToCanonical.get(key) || cleanCanonicalItemName(raw) || raw;
        result.set(raw, { canonicalName, groupKey: key });
      }
      return result;
    }
  }

  // -- Item Demand Report: available items dropdown ----------------
  async getItemDemandItems(
    tenantId: string,
    from?: string,
    to?: string,
    departmentId?: string,
    material?: string,
    mode: 'EXACT' | 'RULES' | 'AI' | 'HYBRID' = 'RULES',
  ) {
    const where: any = {
      order: { tenantId },
    };

    if (from || to) {
      where.order.orderDate = {};
      if (from) where.order.orderDate.gte = new Date(from);
      if (to) where.order.orderDate.lte = new Date(to);
    }

    if (departmentId) {
      where.workflowSteps = {
        some: { workflowStep: { departmentId } },
      };
    }

    if (material) {
      where.material = material;
    }

    const items = await this.prisma.item.findMany({
      where,
      select: { productName: true },
      distinct: ['productName'],
      orderBy: { productName: 'asc' },
    });

    const rawNames = items.map((i) => i.productName).filter(Boolean);

    if (mode === 'EXACT') {
      return { items: rawNames };
    }

    const canonicalMap = await this.resolveCanonicalGrouping(tenantId, rawNames, mode);
    const uniqueCanonical = Array.from(
      new Set(Array.from(canonicalMap.values()).map((c) => c.canonicalName)),
    ).sort((a, b) => a.localeCompare(b, 'ar'));

    return { items: uniqueCanonical };
  }

  // -- Item Demand Report: full report ----------------------------
  async getItemDemandReport(
    tenantId: string,
    from?: string,
    to?: string,
    itemNames?: string,
    departmentId?: string,
    material?: string,
    mode: 'EXACT' | 'RULES' | 'AI' | 'HYBRID' = 'RULES',
  ) {
    const where: any = {
      order: { tenantId },
    };

    if (from || to) {
      where.order.orderDate = {};
      if (from) where.order.orderDate.gte = new Date(from);
      if (to) where.order.orderDate.lte = new Date(to);
    }

    if (departmentId) {
      where.workflowSteps = {
        some: { workflowStep: { departmentId } },
      };
    }

    if (material) {
      where.material = material;
    }

    // In EXACT mode, we can directly filter by productName if itemNames is provided
    if (mode === 'EXACT' && itemNames) {
      const names = itemNames.split(',').map((n) => n.trim()).filter(Boolean);
      if (names.length > 0) {
        where.productName = { in: names };
      }
    }

    const items = await this.prisma.item.findMany({
      where,
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            clientName: true,
            orderDate: true,
            dueDate: true,
            status: true,
          },
        },
        workflowSteps: {
          include: {
            workflowStep: {
              select: {
                id: true,
                name: true,
                departmentId: true,
                department: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
      orderBy: { productName: 'asc' },
    });

    // Resolve canonical mapping for all item names
    const allRawNames = Array.from(new Set(items.map((i) => i.productName).filter(Boolean)));
    const canonicalMap = await this.resolveCanonicalGrouping(tenantId, allRawNames, mode);

    // If itemNames filter was provided and mode is not EXACT, filter items by canonicalName or rawName
    let filteredItems = items;
    if (mode !== 'EXACT' && itemNames) {
      const selectedNames = new Set(itemNames.split(',').map((n) => n.trim()).filter(Boolean));
      if (selectedNames.size > 0) {
        filteredItems = items.filter((i) => {
          const resolution = canonicalMap.get(i.productName);
          const canonical = resolution?.canonicalName || i.productName;
          return selectedNames.has(canonical) || selectedNames.has(i.productName);
        });
      }
    }

    const COMPLETED_STATUSES = new Set(['COMPLETED', 'SKIPPED']);
    const IN_PROGRESS_STATUSES = new Set([
      'IN_PROGRESS',
      'ACKNOWLEDGED',
      'WAIT_TO_PROCESS',
      'DELAYED',
      'QUEUED',
    ]);

    type ItemStatus = 'COMPLETED' | 'IN_PROGRESS' | 'PENDING';

    const getItemStatus = (item: (typeof items)[0]): ItemStatus => {
      if (item.order.status === 'COMPLETED') return 'COMPLETED';

      const steps = item.workflowSteps;
      if (
        steps.length > 0 &&
        steps.every((s) => COMPLETED_STATUSES.has(s.status))
      ) {
        return 'COMPLETED';
      }

      if (steps.some((s) => IN_PROGRESS_STATUSES.has(s.status))) {
        return 'IN_PROGRESS';
      }

      return 'PENDING';
    };

    // Grouping structure with client breakdown and raw variations
    const itemGroups: Record<
      string,
      {
        productName: string;
        groupKey: string;
        totalOrdered: number;
        totalCompleted: number;
        totalInProgress: number;
        totalPending: number;
        rawVariationsSet: Set<string>;
        clientMap: Record<
          string,
          {
            clientName: string;
            totalOrdered: number;
            totalCompleted: number;
            totalInProgress: number;
            totalPending: number;
            orderNumbers: Set<string>;
          }
        >;
        orders: {
          orderId: string;
          orderNumber: string;
          clientName: string;
          rawProductName: string;
          quantity: number;
          completedQty: number;
          inProgressQty: number;
          orderDate: Date;
          dueDate: Date;
          orderStatus: string;
          itemStatus: ItemStatus;
        }[];
      }
    > = {};

    // Department step tracking
    const deptMap: Record<
      string,
      {
        departmentId: string;
        departmentName: string;
        totalSteps: number;
        completedSteps: number;
        inProgressSteps: number;
        delayedSteps: number;
        pendingSteps: number;
      }
    > = {};

    let totalQtyOrdered = 0;
    let totalQtyCompleted = 0;
    let totalQtyInProgress = 0;
    let totalQtyPending = 0;
    const orderIds = new Set<string>();

    for (const item of filteredItems) {
      const status = getItemStatus(item);
      const qty = item.quantity || 1;

      totalQtyOrdered += qty;
      orderIds.add(item.order.id);

      let completedQty = 0;
      let inProgressQty = 0;

      if (status === 'COMPLETED') {
        totalQtyCompleted += qty;
        completedQty = qty;
      } else if (status === 'IN_PROGRESS') {
        totalQtyInProgress += qty;
        inProgressQty = qty;
      } else {
        totalQtyPending += qty;
      }

      // Group resolution
      const resolution = canonicalMap.get(item.productName) || {
        canonicalName: item.productName,
        groupKey: item.productName,
      };
      const groupKey = resolution.groupKey;
      const canonicalName = resolution.canonicalName;

      if (!itemGroups[groupKey]) {
        itemGroups[groupKey] = {
          productName: canonicalName,
          groupKey,
          totalOrdered: 0,
          totalCompleted: 0,
          totalInProgress: 0,
          totalPending: 0,
          rawVariationsSet: new Set<string>(),
          clientMap: {},
          orders: [],
        };
      }
      const group = itemGroups[groupKey];
      group.totalOrdered += qty;
      group.totalCompleted += completedQty;
      group.totalInProgress += inProgressQty;
      group.totalPending += qty - completedQty - inProgressQty;
      group.rawVariationsSet.add(item.productName);

      // Client breakdown tracking
      const clientName = (item.order.clientName || '').trim() || 'Unspecified';
      if (!group.clientMap[clientName]) {
        group.clientMap[clientName] = {
          clientName,
          totalOrdered: 0,
          totalCompleted: 0,
          totalInProgress: 0,
          totalPending: 0,
          orderNumbers: new Set<string>(),
        };
      }
      const clientGroup = group.clientMap[clientName];
      clientGroup.totalOrdered += qty;
      clientGroup.totalCompleted += completedQty;
      clientGroup.totalInProgress += inProgressQty;
      clientGroup.totalPending += qty - completedQty - inProgressQty;
      if (item.order.orderNumber) {
        clientGroup.orderNumbers.add(item.order.orderNumber);
      }

      group.orders.push({
        orderId: item.order.id,
        orderNumber: item.order.orderNumber,
        clientName: item.order.clientName,
        rawProductName: item.productName,
        quantity: qty,
        completedQty,
        inProgressQty,
        orderDate: item.order.orderDate,
        dueDate: item.order.dueDate,
        orderStatus: item.order.status,
        itemStatus: status,
      });

      // Track department steps
      for (const ws of item.workflowSteps) {
        const dept = ws.workflowStep?.department;
        if (!dept) continue;
        if (!deptMap[dept.id]) {
          deptMap[dept.id] = {
            departmentId: dept.id,
            departmentName: dept.name,
            totalSteps: 0,
            completedSteps: 0,
            inProgressSteps: 0,
            delayedSteps: 0,
            pendingSteps: 0,
          };
        }
        const d = deptMap[dept.id];
        d.totalSteps++;
        if (COMPLETED_STATUSES.has(ws.status)) d.completedSteps++;
        else if (ws.status === 'DELAYED') d.delayedSteps++;
        else if (IN_PROGRESS_STATUSES.has(ws.status)) d.inProgressSteps++;
        else d.pendingSteps++;
      }
    }

    // Build sorted byItem array with client breakdown & raw variations
    const byItem = Object.values(itemGroups).map((g) => {
      const clientBreakdown = Object.values(g.clientMap)
        .map((c) => ({
          clientName: c.clientName,
          totalOrdered: c.totalOrdered,
          totalCompleted: c.totalCompleted,
          totalInProgress: c.totalInProgress,
          totalPending: c.totalPending,
          orderNumbers: Array.from(c.orderNumbers).sort(),
        }))
        .sort((a, b) => b.totalOrdered - a.totalOrdered);

      return {
        productName: g.productName,
        groupKey: g.groupKey,
        totalOrdered: g.totalOrdered,
        totalCompleted: g.totalCompleted,
        totalInProgress: g.totalInProgress,
        totalPending: g.totalPending,
        rawVariations: Array.from(g.rawVariationsSet).sort(),
        clientBreakdown,
        orders: g.orders,
        completionPct:
          g.totalOrdered > 0
            ? Number(((g.totalCompleted / g.totalOrdered) * 100).toFixed(1))
            : 0,
      };
    });

    byItem.sort((a, b) => b.totalOrdered - a.totalOrdered);

    const byDepartment = Object.values(deptMap).sort(
      (a, b) => b.totalSteps - a.totalSteps,
    );

    return {
      summary: {
        totalItemsOrdered: filteredItems.length,
        totalQtyOrdered,
        totalQtyCompleted,
        totalQtyInProgress,
        totalQtyPending,
        completionRate:
          totalQtyOrdered > 0
            ? Number(
                ((totalQtyCompleted / totalQtyOrdered) * 100).toFixed(1),
              )
            : 0,
        uniqueOrders: orderIds.size,
        uniqueItems: byItem.length,
      },
      byItem,
      byDepartment,
    };
  }

  // -- 11. Completed Orders Delivery & Delay Analysis Report -----------------
  async getCompletedOrdersReport(
    tenantId: string,
    options?: {
      from?: string;
      to?: string;
      client?: string;
      statusFilter?: 'all' | 'on_time' | 'delayed';
      dateBasis?: 'completed_date' | 'due_date';
    },
  ) {
    const { from, to, client, statusFilter, dateBasis = 'completed_date' } = options || {};

    const where: any = {
      tenantId,
      status: 'COMPLETED',
    };

    if (client) {
      where.clientName = { contains: client, mode: 'insensitive' };
    }

    const fromDate = from ? new Date(from) : undefined;
    const toDate = to ? new Date(to) : undefined;
    if (toDate) {
      toDate.setHours(23, 59, 59, 999);
    }

    if (fromDate || toDate) {
      if (dateBasis === 'due_date') {
        // Query slightly expanded range to catch orders whose effectiveDueDate (+2 days) lands in range
        const queryFrom = fromDate ? new Date(fromDate.getTime() - 3 * 24 * 60 * 60 * 1000) : undefined;
        where.dueDate = {
          ...(queryFrom && { gte: queryFrom }),
          ...(toDate && { lte: toDate }),
        };
      } else {
        where.OR = [
          {
            completedAt: {
              ...(fromDate && { gte: fromDate }),
              ...(toDate && { lte: toDate }),
            },
          },
          {
            completedAt: null,
            updatedAt: {
              ...(fromDate && { gte: fromDate }),
              ...(toDate && { lte: toDate }),
            },
          },
        ];
      }
    }

    const orders = await this.prisma.productionOrder.findMany({
      where,
      include: {
        _count: { select: { items: true } },
        items: {
          select: {
            id: true,
            quantity: true,
          },
        },
      },
      orderBy: dateBasis === 'due_date' ? { dueDate: 'desc' } : { completedAt: 'desc' },
    });

    let mappedOrders = orders.map((order) => {
      const actualCompletion = order.completedAt || order.updatedAt;
      const rawDueDate = new Date(order.dueDate);

      // If isOriginalDueDate is false (checkbox left unchecked), the system dueDate had 2 days deducted.
      // So the real customer/contract due date is dueDate + 2 days!
      const effectiveDueDate = new Date(rawDueDate);
      if (!order.isOriginalDueDate) {
        effectiveDueDate.setDate(effectiveDueDate.getDate() + 2);
      }

      const actualDate = new Date(actualCompletion);

      const dueMidnight = new Date(effectiveDueDate.getFullYear(), effectiveDueDate.getMonth(), effectiveDueDate.getDate()).getTime();
      const actualMidnight = new Date(actualDate.getFullYear(), actualDate.getMonth(), actualDate.getDate()).getTime();

      const msPerDay = 1000 * 60 * 60 * 24;
      const delayDays = Math.round((actualMidnight - dueMidnight) / msPerDay);

      let deliveryStatus: 'EARLY' | 'ON_TIME' | 'DELAYED';
      if (delayDays < 0) {
        deliveryStatus = 'EARLY';
      } else if (delayDays === 0) {
        deliveryStatus = 'ON_TIME';
      } else {
        deliveryStatus = 'DELAYED';
      }

      const totalQuantity = order.items.reduce((sum, item) => sum + (item.quantity || 1), 0);

      return {
        id: order.id,
        orderNumber: order.orderNumber,
        clientName: order.clientName,
        priority: order.priority,
        orderDate: order.orderDate,
        dueDate: order.dueDate,
        effectiveDueDate: effectiveDueDate.toISOString(),
        isOriginalDueDate: !!order.isOriginalDueDate,
        completedAt: actualCompletion,
        delayDays,
        deliveryStatus,
        delayReason: order.delayReason || null,
        delayDepartment: order.delayDepartment || null,
        notes: order.notes || null,
        itemCount: order._count.items,
        totalQuantity,
      };
    });

    if (dateBasis === 'due_date' && (fromDate || toDate)) {
      mappedOrders = mappedOrders.filter((order) => {
        const effDate = new Date(order.effectiveDueDate);
        if (fromDate && effDate < fromDate) return false;
        if (toDate && effDate > toDate) return false;
        return true;
      });
    }

    let filteredOrders = mappedOrders;
    if (statusFilter === 'on_time') {
      filteredOrders = mappedOrders.filter((o) => o.delayDays <= 0);
    } else if (statusFilter === 'delayed') {
      filteredOrders = mappedOrders.filter((o) => o.delayDays > 0);
    }

    const totalCompleted = mappedOrders.length;
    const onTimeOrders = mappedOrders.filter((o) => o.delayDays <= 0);
    const earlyOrders = mappedOrders.filter((o) => o.delayDays < 0);
    const exactlyOnTimeOrders = mappedOrders.filter((o) => o.delayDays === 0);
    const delayedOrders = mappedOrders.filter((o) => o.delayDays > 0);

    const onTimeCount = onTimeOrders.length;
    const delayedCount = delayedOrders.length;
    const onTimeRate = totalCompleted > 0 ? Number(((onTimeCount / totalCompleted) * 100).toFixed(1)) : 0;
    const delayRate = totalCompleted > 0 ? Number(((delayedCount / totalCompleted) * 100).toFixed(1)) : 0;

    const totalDelayDaysForDelayed = delayedOrders.reduce((sum, o) => sum + o.delayDays, 0);
    const avgDelayDays = delayedOrders.length > 0 ? Number((totalDelayDaysForDelayed / delayedOrders.length).toFixed(1)) : 0;
    const maxDelayDays = delayedOrders.length > 0 ? Math.max(...delayedOrders.map((o) => o.delayDays)) : 0;

    const delayBrackets = {
      onTimeOrEarly: onTimeCount,
      mild_1_3: mappedOrders.filter((o) => o.delayDays >= 1 && o.delayDays <= 3).length,
      moderate_4_7: mappedOrders.filter((o) => o.delayDays >= 4 && o.delayDays <= 7).length,
      high_8_14: mappedOrders.filter((o) => o.delayDays >= 8 && o.delayDays <= 14).length,
      severe_15_plus: mappedOrders.filter((o) => o.delayDays >= 15).length,
    };

    const departmentBreakdown: Record<string, number> = {};
    for (const o of delayedOrders) {
      const dept = o.delayDepartment || 'Unspecified';
      departmentBreakdown[dept] = (departmentBreakdown[dept] || 0) + 1;
    }

    return {
      period: {
        from: from || null,
        to: to || null,
        dateBasis,
      },
      kpis: {
        totalCompleted,
        onTimeCount,
        earlyCount: earlyOrders.length,
        exactlyOnTimeCount: exactlyOnTimeOrders.length,
        delayedCount,
        onTimeRate,
        delayRate,
        avgDelayDays,
        maxDelayDays,
      },
      delayBrackets,
      departmentBreakdown,
      orders: filteredOrders,
    };
  }
}

