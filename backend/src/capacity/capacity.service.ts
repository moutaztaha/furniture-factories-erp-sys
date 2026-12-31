// ============================================================
// Capacity Service - Machine load calculation & forecasting
// ============================================================

import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class CapacityService {
  constructor(private prisma: PrismaService) {}

  // -- Shift / Capacity CRUD ---------------------------------

  async upsertCapacity(tenantId: string, data: {
    machineId: string;
    date: Date;
    shiftStart?: string;
    shiftEnd?: string;
    availableMinutes?: number;
    efficiencyFactor?: number;
    downtimeMinutes?: number;
    laborCount?: number;
  }) {
    return this.prisma.machineCapacity.upsert({
      where: { machineId_date: { machineId: data.machineId, date: data.date } },
      create: { tenantId, ...data },
      update: data,
    });
  }

  async getCapacity(machineId: string, startDate: Date, endDate: Date) {
    return this.prisma.machineCapacity.findMany({
      where: { machineId, date: { gte: startDate, lte: endDate } },
      include: { machine: { include: { department: true } } },
      orderBy: { date: 'asc' },
    });
  }

  // -- Load Calculation --------------------------------------

  async calculateMachineLoad(tenantId: string, startDate: Date, endDate: Date) {
    // Get all machines with their capacity entries and active workflow steps
    const machines = await this.prisma.machine.findMany({
      where: { tenantId },
      include: {
        department: true,
        capacities: {
          where: { date: { gte: startDate, lte: endDate } },
          orderBy: { date: 'asc' },
        },
        workflowSteps: {
          include: {
            itemWorkflowSteps: {
              where: { status: { in: ['QUEUED', 'IN_PROGRESS'] } },
              include: {
                item: {
                  include: {
                    order: { select: { orderNumber: true, dueDate: true, priority: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    return machines.map((machine) => {
      const activeSteps = machine.workflowSteps.flatMap((ws) =>
        ws.itemWorkflowSteps.map((iws) => ({
          itemId: iws.itemId,
          productName: iws.item.productName,
          orderNumber: iws.item.order.orderNumber,
          dueDate: iws.item.order.dueDate,
          priority: iws.item.order.priority,
          estimatedMinutes: ws.estimatedDurationMinutes * iws.item.quantity,
          status: iws.status,
        })),
      );

      const totalBookedMinutes = activeSteps.reduce((sum, s) => sum + s.estimatedMinutes, 0);

      // Calculate available capacity per day over the date range
      const days = this.getDaysInRange(startDate, endDate);
      const capacityByDay = days.map((day) => {
        const cap = machine.capacities.find(
          (c) => new Date(c.date).toDateString() === day.toDateString(),
        );
        const available = cap?.availableMinutes ?? 480;
        const efficiency = cap?.efficiencyFactor ?? 0.85;
        const downtime = cap?.downtimeMinutes ?? 0;
        const effectiveMinutes = Math.round((available - downtime) * efficiency);
        const booked = cap?.bookedMinutes ?? 0;

        return {
          date: day.toISOString().split('T')[0],
          available,
          effective: effectiveMinutes,
          booked,
          remaining: effectiveMinutes - booked,
          utilizationPercent: effectiveMinutes > 0
            ? Math.round((booked / effectiveMinutes) * 100)
            : 0,
          status: this.getLoadStatus(booked, effectiveMinutes),
        };
      });

      const avgUtilization = capacityByDay.length > 0
        ? Math.round(capacityByDay.reduce((sum, d) => sum + d.utilizationPercent, 0) / capacityByDay.length)
        : 0;

      return {
        machineId: machine.id,
        machineName: machine.name,
        machineCode: machine.code,
        department: machine.department.name,
        departmentType: machine.department.type,
        machineStatus: machine.status,
        activeSteps: activeSteps.length,
        totalBookedMinutes,
        avgUtilization,
        capacityByDay,
        queuedItems: activeSteps,
      };
    });
  }

  // -- Department-level Summary -------------------------------

  async getDepartmentLoad(tenantId: string, startDate: Date, endDate: Date) {
    const machineLoads = await this.calculateMachineLoad(tenantId, startDate, endDate);

    const byDept: Record<string, any> = {};
    for (const ml of machineLoads) {
      if (!byDept[ml.department]) {
        byDept[ml.department] = {
          department: ml.department,
          departmentType: ml.departmentType,
          machines: [],
          totalActiveSteps: 0,
          totalBookedMinutes: 0,
          avgUtilization: 0,
        };
      }
      byDept[ml.department].machines.push(ml);
      byDept[ml.department].totalActiveSteps += ml.activeSteps;
      byDept[ml.department].totalBookedMinutes += ml.totalBookedMinutes;
    }

    return Object.values(byDept).map((dept: any) => {
      dept.avgUtilization = dept.machines.length > 0
        ? Math.round(dept.machines.reduce((s: number, m: any) => s + m.avgUtilization, 0) / dept.machines.length)
        : 0;
      return dept;
    });
  }

  // -- Forecast Engine ---------------------------------------

  async forecastBottlenecks(tenantId: string, daysAhead = 7) {
    const startDate = new Date();
    const endDate = new Date();
    endDate.setDate(endDate.getDate() + daysAhead);

    const loads = await this.calculateMachineLoad(tenantId, startDate, endDate);
    const bottlenecks: any[] = [];

    for (const machine of loads) {
      const overloadedDays = machine.capacityByDay.filter((d) => d.status === 'overloaded');
      if (overloadedDays.length > 0) {
        bottlenecks.push({
          machineId: machine.machineId,
          machineName: machine.machineName,
          machineCode: machine.machineCode,
          department: machine.department,
          overloadedDays: overloadedDays.length,
          avgUtilization: machine.avgUtilization,
          severity: overloadedDays.length > 3 ? 'CRITICAL' : 'WARNING',
          queuedItemCount: machine.queuedItems.length,
        });
      }
    }

    return bottlenecks.sort((a, b) => b.avgUtilization - a.avgUtilization);
  }

  // -- Helpers -----------------------------------------------

  private getDaysInRange(start: Date, end: Date): Date[] {
    const days: Date[] = [];
    const current = new Date(start);
    while (current <= end) {
      days.push(new Date(current));
      current.setDate(current.getDate() + 1);
    }
    return days;
  }

  private getLoadStatus(booked: number, effective: number): string {
    if (effective <= 0) return 'offline';
    const pct = (booked / effective) * 100;
    if (pct >= 100) return 'overloaded';
    if (pct >= 80) return 'heavy';
    if (pct >= 50) return 'moderate';
    if (pct > 0) return 'light';
    return 'idle';
  }
}
