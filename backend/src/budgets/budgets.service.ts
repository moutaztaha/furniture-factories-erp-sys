import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface CreateBudgetDto {
  name: string;
  fiscalYear: number;
  lines: Array<{
    accountId: string;
    costCentreId?: string;
    month: number;
    amount: number;
  }>;
}

export interface UpdateBudgetDto {
  name?: string;
  lines?: Array<{
    accountId: string;
    costCentreId?: string;
    month: number;
    amount: number;
  }>;
}

@Injectable()
export class BudgetsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(tenantId: string, dto: CreateBudgetDto) {
    return this.prisma.budget.create({
      data: {
        tenantId,
        name: dto.name,
        fiscalYear: dto.fiscalYear,
        lines: {
          create: (dto.lines || []).map((l) => ({
            accountId: l.accountId,
            costCentreId: l.costCentreId || null,
            month: l.month,
            amount: l.amount,
          })),
        },
      },
      include: { lines: true },
    });
  }

  async findAll(tenantId: string) {
    return this.prisma.budget.findMany({
      where: { tenantId },
      orderBy: [{ fiscalYear: 'desc' }, { name: 'asc' }],
      include: { lines: true },
    });
  }

  async findOne(tenantId: string, id: string) {
    const budget = await this.prisma.budget.findUnique({
      where: { id },
      include: { lines: true },
    });
    if (!budget || budget.tenantId !== tenantId) {
      throw new NotFoundException('Budget not found');
    }
    return budget;
  }

  async update(tenantId: string, id: string, dto: UpdateBudgetDto) {
    const budget = await this.findOne(tenantId, id);
    if (budget.status === 'APPROVED') {
      throw new BadRequestException('Cannot edit an approved budget');
    }

    // If lines provided, replace all lines
    if (dto.lines) {
      await this.prisma.budgetLine.deleteMany({ where: { budgetId: id } });
      await this.prisma.budgetLine.createMany({
        data: dto.lines.map((l) => ({
          budgetId: id,
          accountId: l.accountId,
          costCentreId: l.costCentreId || null,
          month: l.month,
          amount: l.amount,
        })),
      });
    }

    return this.prisma.budget.update({
      where: { id },
      data: { name: dto.name ?? budget.name },
      include: { lines: true },
    });
  }

  async approve(tenantId: string, id: string) {
    const budget = await this.findOne(tenantId, id);
    if (budget.status === 'APPROVED') {
      throw new BadRequestException('Budget already approved');
    }
    return this.prisma.budget.update({
      where: { id },
      data: { status: 'APPROVED' },
      include: { lines: true },
    });
  }

  async vsActual(tenantId: string, id: string) {
    const budget = await this.findOne(tenantId, id);

    // Group budget lines by accountId + month
    const linesByKey = new Map<string, { accountId: string; month: number; budgeted: number; costCentreId: string | null }>();
    for (const line of budget.lines) {
      const key = `${line.accountId}_${line.month}`;
      linesByKey.set(key, {
        accountId: line.accountId,
        month: line.month,
        budgeted: line.amount,
        costCentreId: line.costCentreId,
      });
    }

    // Get all unique account IDs
    const accountIds = [...new Set(budget.lines.map((l) => l.accountId))];

    // Fetch account details
    const accounts = await this.prisma.accountingAccount.findMany({
      where: { id: { in: accountIds } },
    });
    const accountMap = new Map(accounts.map((a) => [a.id, a]));

    // For each budget line, query actual spend from JournalLines
    const results: Array<{
      accountId: string;
      accountCode: string;
      accountName: string;
      month: number;
      budgeted: number;
      actual: number;
      variance: number;
      percentUsed: number;
    }> = [];

    for (const [, line] of linesByKey) {
      const account = accountMap.get(line.accountId);
      if (!account) continue;

      // Calculate month date range
      const monthStart = new Date(budget.fiscalYear, line.month - 1, 1);
      const monthEnd = new Date(budget.fiscalYear, line.month, 0, 23, 59, 59, 999);

      // Query actual: for EXPENSE accounts, sum debits; for REVENUE, sum credits
      const agg = await this.prisma.accountingJournalLine.aggregate({
        _sum: { debit: true, credit: true },
        where: {
          accountId: line.accountId,
          entry: {
            tenantId,
            status: 'POSTED',
            postingDate: { gte: monthStart, lte: monthEnd },
          },
        },
      });

      const debit = Number(agg._sum.debit || 0);
      const credit = Number(agg._sum.credit || 0);

      // For expense accounts, actual = debit - credit
      // For revenue accounts, actual = credit - debit
      const isExpense = account.type === 'EXPENSE';
      const actual = isExpense ? debit - credit : credit - debit;

      const variance = line.budgeted - actual;
      const percentUsed = line.budgeted > 0 ? (actual / line.budgeted) * 100 : 0;

      results.push({
        accountId: line.accountId,
        accountCode: account.code,
        accountName: account.name,
        month: line.month,
        budgeted: line.budgeted,
        actual,
        variance,
        percentUsed: Math.round(percentUsed * 100) / 100,
      });
    }

    // Sort by month, then account code
    results.sort((a, b) => a.month - b.month || a.accountCode.localeCompare(b.accountCode));

    // Summary totals
    const totalBudgeted = results.reduce((s, r) => s + r.budgeted, 0);
    const totalActual = results.reduce((s, r) => s + r.actual, 0);

    return {
      budget: { id: budget.id, name: budget.name, fiscalYear: budget.fiscalYear, status: budget.status },
      lines: results,
      totals: {
        budgeted: totalBudgeted,
        actual: totalActual,
        variance: totalBudgeted - totalActual,
        percentUsed: totalBudgeted > 0 ? Math.round((totalActual / totalBudgeted) * 10000) / 100 : 0,
      },
    };
  }
}
