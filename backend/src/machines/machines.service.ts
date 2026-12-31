import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class MachinesService {
  constructor(private prisma: PrismaService) {}

  async findAll(tenantId: string) {
    return this.prisma.machine.findMany({
      where: { tenantId },
      include: { department: true },
      orderBy: { name: 'asc' },
    });
  }

  async findOne(id: string, tenantId: string) {
    const machine = await this.prisma.machine.findFirst({
      where: { id, tenantId },
      include: { department: true, capacities: { take: 30, orderBy: { date: 'desc' } } },
    });
    if (!machine) throw new NotFoundException('Machine not found');
    return machine;
  }

  async getAvailability(id: string, tenantId: string, startDate: string, endDate: string) {
    const machine = await this.findOne(id, tenantId);

    const capacities = await this.prisma.machineCapacity.findMany({
      where: {
        machineId: id,
        date: {
          gte: new Date(startDate),
          lte: new Date(endDate),
        },
      },
      orderBy: { date: 'asc' },
    });

    return {
      machine: { id: machine.id, name: machine.name, code: machine.code },
      capacities: capacities.map((c) => ({
        date: c.date,
        availableMinutes: c.availableMinutes,
        bookedMinutes: c.bookedMinutes,
        freeMinutes: Math.max(0, c.availableMinutes * c.efficiencyFactor - c.bookedMinutes - c.downtimeMinutes),
        utilizationPercent: c.availableMinutes > 0
          ? Math.round((c.bookedMinutes / (c.availableMinutes * c.efficiencyFactor)) * 100)
          : 0,
      })),
    };
  }

  async updateStatus(id: string, uiStatus: string, tenantId: string) {
    const statusMap: Record<string, any> = {
      ACTIVE: 'ACTIVE',
      MAINTENANCE: 'MAINTENANCE',
      OFFLINE: 'INACTIVE',
    };
    
    const dbStatus = statusMap[uiStatus] || 'ACTIVE';

    const machine = await this.prisma.machine.update({
      where: { id }, // id is unique uuid
      data: { status: dbStatus },
    });

    if (dbStatus === 'MAINTENANCE') {
      // Pause only IN_PROGRESS steps
      await this.prisma.itemWorkflowStep.updateMany({
        where: { assignedMachineId: machine.id, status: 'IN_PROGRESS' },
        data: { status: 'DELAYED', notes: 'Auto-paused: Machine entered MAINTENANCE mode' },
      });

      // Generate Alert
      await this.prisma.alert.create({
        data: {
          tenantId,
          type: 'MACHINE_DOWN',
          severity: 'CRITICAL',
          title: `Machine Down: ${machine.name}`,
          message: `${machine.name} (${machine.code}) entered Maintenance. Active jobs were auto-paused.`,
        },
      });
    }

    return machine;
  }

  async create(data: any, tenantId: string) {
    return this.prisma.machine.create({
      data: {
        ...data,
        tenantId,
      },
    });
  }

  async updateMachine(id: string, data: any, tenantId: string) {
    return this.prisma.machine.update({
      where: { id, tenantId },
      data,
    });
  }

  async remove(id: string, tenantId: string) {
    return this.prisma.machine.delete({
      where: { id, tenantId },
    });
  }
}
