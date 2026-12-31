import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class LaborRatesService {
  constructor(private readonly prisma: PrismaService) {}

  list(tenantId: string) {
    return this.prisma.laborRate.findMany({
      where: { tenantId },
      orderBy: [{ isActive: 'desc' }, { code: 'asc' }],
    });
  }

  async create(tenantId: string, data: { code: string; name: string; costPerHour: number; isActive?: boolean }) {
    return this.prisma.laborRate.create({
      data: {
        tenantId,
        code: data.code.trim().toUpperCase(),
        name: data.name.trim(),
        costPerHour: Math.max(0, Number(data.costPerHour) || 0),
        isActive: data.isActive ?? true,
      },
    });
  }

  async update(id: string, tenantId: string, data: Partial<{ code: string; name: string; costPerHour: number; isActive: boolean }>) {
    const found = await this.prisma.laborRate.findFirst({ where: { id, tenantId } });
    if (!found) throw new NotFoundException('Labor rate not found');
    return this.prisma.laborRate.update({
      where: { id },
      data: {
        ...(data.code !== undefined ? { code: data.code.trim().toUpperCase() } : {}),
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(data.costPerHour !== undefined ? { costPerHour: Math.max(0, Number(data.costPerHour) || 0) } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      },
    });
  }

  async remove(id: string, tenantId: string) {
    const found = await this.prisma.laborRate.findFirst({ where: { id, tenantId } });
    if (!found) throw new NotFoundException('Labor rate not found');
    await this.prisma.laborRate.delete({ where: { id } });
    return { success: true };
  }

  async getActiveRateByCode(tenantId: string, code: string | null | undefined) {
    if (!code) return null;
    return this.prisma.laborRate.findFirst({ where: { tenantId, code, isActive: true } });
  }
}
