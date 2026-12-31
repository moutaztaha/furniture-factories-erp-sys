import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Accounting reports — trial balance, profit & loss, balance sheet, aging.
 *
 * All reports exclude VOID journal entries. Ranges are inclusive of
 * `from` and `to` dates (day-precision). Balances use the accounting
 * convention: debits increase ASSET and EXPENSE accounts; credits
 * increase LIABILITY, EQUITY, REVENUE accounts.
 */
@Injectable()
export class AccountingReportsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Trial balance: one row per account, debit/credit totals across the range. */
  async trialBalance(tenantId: string, from: string, to: string) {
    const range = this.parseRange(from, to);
    const accounts = await this.prisma.accountingAccount.findMany({
      where: { tenantId },
      orderBy: { code: 'asc' },
    });

    const rows: Array<{
      accountCode: string;
      accountName: string;
      type: string;
      debit: number;
      credit: number;
      balance: number;
    }> = [];

    let totalDebit = 0;
    let totalCredit = 0;

    for (const account of accounts) {
      const agg = await this.prisma.accountingJournalLine.aggregate({
        _sum: { debit: true, credit: true },
        where: {
          accountId: account.id,
          entry: {
            tenantId,
            status: 'POSTED',
            postingDate: { gte: range.from, lte: range.to },
          },
        },
      });
      const debit = Number(agg._sum.debit || 0);
      const credit = Number(agg._sum.credit || 0);
      if (debit === 0 && credit === 0) continue; // skip zero-movement accounts

      const isDebitNatured = account.type === 'ASSET' || account.type === 'EXPENSE';
      const balance = isDebitNatured ? debit - credit : credit - debit;

      rows.push({
        accountCode: account.code,
        accountName: account.name,
        type: account.type,
        debit,
        credit,
        balance,
      });
      totalDebit += debit;
      totalCredit += credit;
    }

    return {
      from: range.from.toISOString().slice(0, 10),
      to: range.to.toISOString().slice(0, 10),
      rows,
      totals: { debit: totalDebit, credit: totalCredit, balanced: Math.abs(totalDebit - totalCredit) < 0.01 },
    };
  }

  /** P&L: revenue – expenses across a date range, grouped by account. */
  async profitAndLoss(tenantId: string, from: string, to: string) {
    const range = this.parseRange(from, to);
    const revenueAccounts = await this.accountSummary(tenantId, range, 'REVENUE');
    const expenseAccounts = await this.accountSummary(tenantId, range, 'EXPENSE');

    const totalRevenue = revenueAccounts.reduce((s, r) => s + r.balance, 0);
    const totalExpense = expenseAccounts.reduce((s, r) => s + r.balance, 0);
    const netIncome = totalRevenue - totalExpense;

    return {
      from: range.from.toISOString().slice(0, 10),
      to: range.to.toISOString().slice(0, 10),
      revenue: { rows: revenueAccounts, total: totalRevenue },
      expenses: { rows: expenseAccounts, total: totalExpense },
      netIncome,
    };
  }

  /** Balance sheet as of a date. */
  async balanceSheet(tenantId: string, asOf: string) {
    const asOfDate = new Date(asOf);
    if (Number.isNaN(asOfDate.getTime())) throw new BadRequestException('Invalid asOf date');
    asOfDate.setUTCHours(23, 59, 59, 999);

    const range = { from: new Date('2000-01-01'), to: asOfDate };

    const assets = await this.accountSummary(tenantId, range, 'ASSET');
    const liabilities = await this.accountSummary(tenantId, range, 'LIABILITY');
    const equityRaw = await this.accountSummary(tenantId, range, 'EQUITY');
    const revenueAccounts = await this.accountSummary(tenantId, range, 'REVENUE');
    const expenseAccounts = await this.accountSummary(tenantId, range, 'EXPENSE');

    const totalAssets = assets.reduce((s, r) => s + r.balance, 0);
    const totalLiabilities = liabilities.reduce((s, r) => s + r.balance, 0);
    const totalEquity = equityRaw.reduce((s, r) => s + r.balance, 0);
    const retainedEarningsThisPeriod =
      revenueAccounts.reduce((s, r) => s + r.balance, 0) - expenseAccounts.reduce((s, r) => s + r.balance, 0);

    const equityWithRetained = [
      ...equityRaw,
      {
        accountCode: '3200*',
        accountName: 'Retained Earnings (current period)',
        type: 'EQUITY',
        balance: retainedEarningsThisPeriod,
        debit: 0,
        credit: retainedEarningsThisPeriod,
      },
    ];
    const totalEquityAll = totalEquity + retainedEarningsThisPeriod;

    return {
      asOf: asOfDate.toISOString().slice(0, 10),
      assets: { rows: assets, total: totalAssets },
      liabilities: { rows: liabilities, total: totalLiabilities },
      equity: { rows: equityWithRetained, total: totalEquityAll },
      check: {
        assetsEqualsLiabEquity: Math.abs(totalAssets - (totalLiabilities + totalEquityAll)) < 0.01,
        difference: totalAssets - (totalLiabilities + totalEquityAll),
      },
    };
  }

  // ─── Month close status ─────────────────────────────────────────────────

  async monthCloseStatus(tenantId: string, month: string) {
    // month = "YYYY-MM"
    const startDate = new Date(`${month}-01`);
    const endDate = new Date(startDate.getFullYear(), startDate.getMonth() + 1, 0, 23, 59, 59);

    // 1. All POs in period RECEIVED or CANCELLED?
    const openPOs = await this.prisma.purchaseOrder.count({
      where: { tenantId, status: { in: ['DRAFT', 'ORDERED'] }, createdAt: { gte: startDate, lte: endDate } },
    });

    // 2. All SalesInvoices posted?
    const draftInvoices = await this.prisma.salesInvoice.count({
      where: { tenantId, status: 'DRAFT', invoiceDate: { gte: startDate, lte: endDate } },
    });

    // 3. Payroll run for month POSTED?
    const payrollPosted = await this.prisma.payrollRun.count({
      where: { tenantId, status: { in: ['POSTED', 'PAID'] }, periodFrom: { gte: startDate }, periodTo: { lte: endDate } },
    });

    // 4. All expenses APPROVED or REJECTED?
    const pendingExpenses = await this.prisma.expense.count({
      where: { tenantId, status: 'PENDING', expenseDate: { gte: startDate, lte: endDate } },
    });

    // 5. Trial balance balanced?
    const tb = await this.trialBalance(tenantId, startDate.toISOString().slice(0, 10), endDate.toISOString().slice(0, 10));
    const isBalanced = tb.totals.balanced;

    return {
      month,
      checks: [
        { label: 'All POs received or cancelled', passed: openPOs === 0, detail: openPOs > 0 ? `${openPOs} open POs` : null },
        { label: 'All invoices posted', passed: draftInvoices === 0, detail: draftInvoices > 0 ? `${draftInvoices} draft invoices` : null },
        { label: 'Payroll posted for period', passed: payrollPosted > 0, detail: payrollPosted === 0 ? 'No payroll run found' : null },
        { label: 'All expenses approved/rejected', passed: pendingExpenses === 0, detail: pendingExpenses > 0 ? `${pendingExpenses} pending expenses` : null },
        { label: 'Trial balance is balanced', passed: isBalanced, detail: !isBalanced ? 'Debits ≠ Credits' : null },
      ],
      canClose: openPOs === 0 && draftInvoices === 0 && payrollPosted > 0 && pendingExpenses === 0 && isBalanced,
    };
  }

  // ─── Dashboard summary ──────────────────────────────────────────────────

  async dashboardSummary(tenantId: string) {
    // Cash position (sum of CashAccount balances)
    const cashAccounts = await this.prisma.cashAccount.findMany({ where: { tenantId, isActive: true } });
    const cashPosition = cashAccounts.reduce((s, a) => s + a.currentBalance, 0);

    // AR total (outstanding invoices)
    const arInvoices = await this.prisma.salesInvoice.findMany({
      where: { tenantId, status: { in: ['POSTED', 'PARTIAL'] } },
      select: { totalAmount: true, amountPaid: true },
    });
    const arTotal = arInvoices.reduce((s, i) => s + (i.totalAmount - (i.amountPaid || 0)), 0);

    // AP total (outstanding POs)
    const apPos = await this.prisma.purchaseOrder.findMany({
      where: { tenantId, status: 'RECEIVED' },
      include: { items: { select: { quantity: true, unitPrice: true } } },
    });
    const apTotal = apPos.reduce(
      (s, po) => s + po.items.reduce((si, i) => si + (i.quantity * (i.unitPrice || 0)), 0) - (po.amountPaid || 0),
      0,
    );

    // Stock value (quantityAvailable * material.currentCost)
    const stockLevels = await this.prisma.stockLevel.findMany({
      where: { tenantId },
      select: { quantityAvailable: true, material: { select: { currentCost: true } } },
    });
    const stockValue = stockLevels.reduce(
      (s, sl) => s + (sl.quantityAvailable * (sl.material.currentCost || 0)),
      0,
    );

    // Monthly expenses (current month)
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const expenses = await this.prisma.expense.findMany({
      where: { tenantId, status: 'POSTED', expenseDate: { gte: monthStart } },
      select: { totalAmount: true },
    });
    const monthlyExpenses = expenses.reduce((s, e) => s + e.totalAmount, 0);

    return {
      cashPosition,
      arTotal,
      apTotal,
      stockValue,
      monthlyExpenses,
      cashAccounts: cashAccounts.map(a => ({ name: a.name, type: a.type, balance: a.currentBalance })),
    };
  }

  // ─── VAT Return ──────────────────────────────────────────────────────────

  async vatReturn(tenantId: string, from: string, to: string) {
    const range = this.parseRange(from, to);

    // Output VAT: account code 2200 — sum credits in period
    const outputVatAccount = await this.prisma.accountingAccount.findFirst({
      where: { tenantId, code: '2200' },
    });

    // Input VAT: account code 1220 — sum debits in period
    const inputVatAccount = await this.prisma.accountingAccount.findFirst({
      where: { tenantId, code: '1220' },
    });

    let outputVat = 0;
    let inputVat = 0;
    const breakdown: Array<{ sourceType: string; outputVat: number; inputVat: number }> = [];

    if (outputVatAccount) {
      // Total output VAT (credits on 2200)
      const agg = await this.prisma.accountingJournalLine.aggregate({
        _sum: { credit: true, debit: true },
        where: {
          accountId: outputVatAccount.id,
          entry: {
            tenantId,
            status: 'POSTED',
            postingDate: { gte: range.from, lte: range.to },
          },
        },
      });
      outputVat = Number(agg._sum.credit || 0) - Number(agg._sum.debit || 0);

      // Breakdown by source type
      const outputBySource = await this.prisma.accountingJournalLine.groupBy({
        by: ['accountId'],
        _sum: { credit: true, debit: true },
        where: {
          accountId: outputVatAccount.id,
          entry: {
            tenantId,
            status: 'POSTED',
            postingDate: { gte: range.from, lte: range.to },
          },
        },
      });

      // Get source types from journal entries
      const outputEntries = await this.prisma.accountingJournalLine.findMany({
        where: {
          accountId: outputVatAccount.id,
          entry: {
            tenantId,
            status: 'POSTED',
            postingDate: { gte: range.from, lte: range.to },
          },
        },
        include: { entry: { select: { sourceType: true } } },
      });

      const outputMap = new Map<string, number>();
      for (const line of outputEntries) {
        const src = line.entry.sourceType || 'MANUAL';
        outputMap.set(src, (outputMap.get(src) || 0) + (Number(line.credit) - Number(line.debit)));
      }
      for (const [src, amt] of outputMap) {
        const existing = breakdown.find((b) => b.sourceType === src);
        if (existing) {
          existing.outputVat = amt;
        } else {
          breakdown.push({ sourceType: src, outputVat: amt, inputVat: 0 });
        }
      }
    }

    if (inputVatAccount) {
      // Total input VAT (debits on 1220)
      const agg = await this.prisma.accountingJournalLine.aggregate({
        _sum: { debit: true, credit: true },
        where: {
          accountId: inputVatAccount.id,
          entry: {
            tenantId,
            status: 'POSTED',
            postingDate: { gte: range.from, lte: range.to },
          },
        },
      });
      inputVat = Number(agg._sum.debit || 0) - Number(agg._sum.credit || 0);

      // Breakdown by source type
      const inputEntries = await this.prisma.accountingJournalLine.findMany({
        where: {
          accountId: inputVatAccount.id,
          entry: {
            tenantId,
            status: 'POSTED',
            postingDate: { gte: range.from, lte: range.to },
          },
        },
        include: { entry: { select: { sourceType: true } } },
      });

      const inputMap = new Map<string, number>();
      for (const line of inputEntries) {
        const src = line.entry.sourceType || 'MANUAL';
        inputMap.set(src, (inputMap.get(src) || 0) + (Number(line.debit) - Number(line.credit)));
      }
      for (const [src, amt] of inputMap) {
        const existing = breakdown.find((b) => b.sourceType === src);
        if (existing) {
          existing.inputVat = amt;
        } else {
          breakdown.push({ sourceType: src, outputVat: 0, inputVat: amt });
        }
      }
    }

    const netVat = outputVat - inputVat;

    return {
      from: range.from.toISOString().slice(0, 10),
      to: range.to.toISOString().slice(0, 10),
      outputVat: Math.round(outputVat * 100) / 100,
      inputVat: Math.round(inputVat * 100) / 100,
      netVat: Math.round(netVat * 100) / 100,
      status: netVat >= 0 ? 'PAYABLE' : 'REFUNDABLE',
      breakdown: breakdown.map((b) => ({
        ...b,
        outputVat: Math.round(b.outputVat * 100) / 100,
        inputVat: Math.round(b.inputVat * 100) / 100,
        net: Math.round((b.outputVat - b.inputVat) * 100) / 100,
      })),
    };
  }

  // ─── helpers ───────────────────────────────────────────────────────────

  private async accountSummary(
    tenantId: string,
    range: { from: Date; to: Date },
    type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE',
  ) {
    const accounts = await this.prisma.accountingAccount.findMany({
      where: { tenantId, type },
      orderBy: { code: 'asc' },
    });
    const rows: Array<{ accountCode: string; accountName: string; type: string; debit: number; credit: number; balance: number }> = [];
    for (const account of accounts) {
      const agg = await this.prisma.accountingJournalLine.aggregate({
        _sum: { debit: true, credit: true },
        where: {
          accountId: account.id,
          entry: {
            tenantId,
            status: 'POSTED',
            postingDate: { gte: range.from, lte: range.to },
          },
        },
      });
      const debit = Number(agg._sum.debit || 0);
      const credit = Number(agg._sum.credit || 0);
      if (debit === 0 && credit === 0) continue;
      const isDebitNatured = type === 'ASSET' || type === 'EXPENSE';
      rows.push({
        accountCode: account.code,
        accountName: account.name,
        type,
        debit,
        credit,
        balance: isDebitNatured ? debit - credit : credit - debit,
      });
    }
    return rows;
  }

  private parseRange(from: string, to: string) {
    const f = new Date(from);
    const t = new Date(to);
    if (Number.isNaN(f.getTime()) || Number.isNaN(t.getTime())) {
      throw new BadRequestException('Invalid from/to date');
    }
    f.setUTCHours(0, 0, 0, 0);
    t.setUTCHours(23, 59, 59, 999);
    if (t < f) throw new BadRequestException('`to` must be >= `from`');
    return { from: f, to: t };
  }
}
