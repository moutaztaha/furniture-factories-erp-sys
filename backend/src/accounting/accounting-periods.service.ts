import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Fiscal period management — open / close / reopen. `createJournalEntry`
 * rejects posts inside a CLOSED period, so closing a period locks the books.
 */
@Injectable()
export class AccountingPeriodsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string) {
    return this.prisma.accountingPeriod.findMany({
      where: { tenantId },
      orderBy: { startDate: 'desc' },
    });
  }

  async create(tenantId: string, dto: { name: string; startDate: string; endDate: string }) {
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate < startDate) {
      throw new BadRequestException('Invalid period dates');
    }
    startDate.setUTCHours(0, 0, 0, 0);
    endDate.setUTCHours(23, 59, 59, 999);

    // Guard against overlapping periods (period A .. period B must not overlap).
    const overlap = await this.prisma.accountingPeriod.findFirst({
      where: {
        tenantId,
        OR: [
          { startDate: { lte: endDate }, endDate: { gte: startDate } },
        ],
      },
    });
    if (overlap) {
      throw new BadRequestException(`Period overlaps with "${overlap.name}"`);
    }

    return this.prisma.accountingPeriod.create({
      data: { tenantId, name: dto.name, startDate, endDate, status: 'OPEN' },
    });
  }

  async close(tenantId: string, id: string) {
    const period = await this.findOrThrow(tenantId, id);
    if (period.status === 'CLOSED') return period;
    return this.prisma.accountingPeriod.update({
      where: { id },
      data: { status: 'CLOSED' },
    });
  }

  async reopen(tenantId: string, id: string) {
    const period = await this.findOrThrow(tenantId, id);
    if (period.status === 'OPEN') return period;
    return this.prisma.accountingPeriod.update({
      where: { id },
      data: { status: 'OPEN' },
    });
  }

  private async findOrThrow(tenantId: string, id: string) {
    const period = await this.prisma.accountingPeriod.findFirst({ where: { id, tenantId } });
    if (!period) throw new NotFoundException('Period not found');
    return period;
  }
}
