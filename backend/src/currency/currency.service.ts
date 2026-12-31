import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface CreateRateDto {
  fromCurrency: string;
  toCurrency?: string;
  rate: number;
  effectiveDate: string;
  source?: string;
}

@Injectable()
export class CurrencyService {
  constructor(private readonly prisma: PrismaService) {}

  async findRates(tenantId: string, fromCurrency?: string) {
    const where: any = { tenantId };
    if (fromCurrency) where.fromCurrency = fromCurrency.toUpperCase();
    return this.prisma.exchangeRate.findMany({
      where,
      orderBy: { effectiveDate: 'desc' },
    });
  }

  async createRate(tenantId: string, dto: CreateRateDto) {
    if (!dto.fromCurrency || !dto.rate || !dto.effectiveDate) {
      throw new BadRequestException('fromCurrency, rate, and effectiveDate are required');
    }
    return this.prisma.exchangeRate.create({
      data: {
        tenantId,
        fromCurrency: dto.fromCurrency.toUpperCase(),
        toCurrency: (dto.toCurrency || 'SAR').toUpperCase(),
        rate: dto.rate,
        effectiveDate: new Date(dto.effectiveDate),
        source: dto.source || 'MANUAL',
      },
    });
  }

  async deleteRate(tenantId: string, id: string) {
    const rate = await this.prisma.exchangeRate.findUnique({ where: { id } });
    if (!rate || rate.tenantId !== tenantId) {
      throw new NotFoundException('Exchange rate not found');
    }
    return this.prisma.exchangeRate.delete({ where: { id } });
  }

  /**
   * Get the most recent exchange rate on or before the given date.
   */
  async getRate(tenantId: string, from: string, to: string, date: Date): Promise<number> {
    const rate = await this.prisma.exchangeRate.findFirst({
      where: {
        tenantId,
        fromCurrency: from.toUpperCase(),
        toCurrency: to.toUpperCase(),
        effectiveDate: { lte: date },
      },
      orderBy: { effectiveDate: 'desc' },
    });
    if (!rate) {
      throw new NotFoundException(`No exchange rate found for ${from}→${to} on or before ${date.toISOString().slice(0, 10)}`);
    }
    return rate.rate;
  }

  async convert(tenantId: string, from: string, to: string, amount: number, dateStr?: string) {
    if (!from || isNaN(amount)) {
      throw new BadRequestException('from and amount are required');
    }

    // If same currency, return as-is
    if (from.toUpperCase() === to.toUpperCase()) {
      return { from: from.toUpperCase(), to: to.toUpperCase(), amount, converted: amount, rate: 1, date: dateStr || new Date().toISOString().slice(0, 10) };
    }

    const date = dateStr ? new Date(dateStr) : new Date();
    const rate = await this.getRate(tenantId, from, to, date);
    const converted = Math.round(amount * rate * 100) / 100;

    return {
      from: from.toUpperCase(),
      to: to.toUpperCase(),
      amount,
      converted,
      rate,
      date: date.toISOString().slice(0, 10),
    };
  }
}
