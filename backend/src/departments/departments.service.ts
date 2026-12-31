import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { DepartmentType } from '@prisma/client';

export interface CreateDepartmentDto {
  name: string;
  nameAr?: string;
  type: DepartmentType;
  description?: string;
}

export interface UpdateDepartmentDto {
  name?: string;
  nameAr?: string;
  type?: DepartmentType;
  description?: string;
}

@Injectable()
export class DepartmentsService {
  constructor(private prisma: PrismaService) {}

  async findAll(tenantId: string) {
    return this.prisma.department.findMany({
      where: { tenantId },
      include: {
        machines: true,
        _count: { select: { users: true, workflowSteps: true } },
      },
      orderBy: { name: 'asc' },
    });
  }

  async findOne(id: string, tenantId: string) {
    const dept = await this.prisma.department.findFirst({
      where: { id, tenantId },
      include: {
        machines: true,
        users: { where: { isActive: true }, select: { id: true, name: true, role: true, email: true } },
      },
    });
    if (!dept) throw new NotFoundException('Department not found');
    return dept;
  }

  async create(tenantId: string, dto: CreateDepartmentDto) {
    return this.prisma.department.create({
      data: {
        tenantId,
        name: dto.name.trim(),
        nameAr: dto.nameAr?.trim() ?? '',
        nameHi: '',
        type: dto.type,
        description: dto.description?.trim() ?? null,
      },
      include: { _count: { select: { users: true, workflowSteps: true } } },
    });
  }

  async update(id: string, tenantId: string, dto: UpdateDepartmentDto) {
    const existing = await this.prisma.department.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Department not found');

    return this.prisma.department.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name.trim() }),
        ...(dto.nameAr !== undefined && { nameAr: dto.nameAr.trim() }),
        ...(dto.type !== undefined && { type: dto.type }),
        ...(dto.description !== undefined && { description: dto.description?.trim() ?? null }),
      },
      include: { _count: { select: { users: true, workflowSteps: true } } },
    });
  }

  async remove(id: string, tenantId: string) {
    const existing = await this.prisma.department.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Department not found');

    // Force-delete regardless of linked steps/users (Option B)
    await this.prisma.department.delete({ where: { id } });
    return { deleted: true, id };
  }

  async getWorkload(id: string, tenantId: string) {
    await this.findOne(id, tenantId);

    const [pending, active, completedToday] = await Promise.all([
      this.prisma.itemWorkflowStep.count({
        where: {
          workflowStep: { departmentId: id },
          status: { in: ['PENDING', 'QUEUED'] },
        },
      }),
      this.prisma.itemWorkflowStep.count({
        where: {
          workflowStep: { departmentId: id },
          status: 'IN_PROGRESS',
        },
      }),
      this.prisma.itemWorkflowStep.count({
        where: {
          workflowStep: { departmentId: id },
          status: 'COMPLETED',
          endTime: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
        },
      }),
    ]);

    return {
      departmentId: id,
      pendingSteps: pending,
      activeSteps: active,
      completedToday,
    };
  }
}
