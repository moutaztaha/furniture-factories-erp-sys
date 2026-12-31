import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class BankReconService {
  constructor(private prisma: PrismaService) {}

  // Import bank statement from CSV
  async importStatement(tenantId: string, cashAccountId: string, fileName: string, csvContent: string) {
    // Validate cash account exists
    const account = await this.prisma.cashAccount.findFirst({ where: { id: cashAccountId, tenantId } });
    if (!account) throw new NotFoundException('Cash account not found');

    // Parse CSV (expected columns: Date, Reference, Description, Debit, Credit, Balance)
    const lines = csvContent.split(/\r?\n/).filter(l => l.trim());
    if (lines.length < 2) throw new BadRequestException('CSV file is empty or has no data rows');

    const entries: any[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = this.parseCsvLine(lines[i]);
      if (cols.length < 4) continue;

      const transactionDate = this.parseDate(cols[0]);
      if (!transactionDate) continue;

      entries.push({
        transactionDate,
        valueDate: cols.length > 5 ? this.parseDate(cols[1]) : null,
        reference: (cols.length > 5 ? cols[2] : cols[1] || '').trim(),
        description: (cols.length > 5 ? cols[3] : cols[2] || '').trim(),
        debit: Math.abs(parseFloat(cols.length > 5 ? cols[4] : cols[3]) || 0),
        credit: Math.abs(parseFloat(cols.length > 5 ? cols[5] : cols[4]) || 0),
        balance: cols.length > 6 ? parseFloat(cols[6]) || null : (cols.length > 5 ? parseFloat(cols[5]) || null : null),
      });
    }

    if (entries.length === 0) throw new BadRequestException('No valid entries found in CSV');

    // Create statement
    const statement = await this.prisma.bankStatement.create({
      data: {
        tenantId,
        cashAccountId,
        statementDate: entries[entries.length - 1].transactionDate,
        fileName,
        entries: { create: entries },
      },
      include: { entries: true },
    });

    // Auto-match
    const matchResult = await this.autoMatch(tenantId, statement.id, cashAccountId);

    return { statement, ...matchResult };
  }

  // Auto-match entries against payments and expenses
  async autoMatch(tenantId: string, statementId: string, cashAccountId: string) {
    const entries = await this.prisma.bankStatementEntry.findMany({
      where: { statementId, matchStatus: 'UNMATCHED' },
    });

    let matched = 0;

    for (const entry of entries) {
      const amount = entry.debit > 0 ? entry.debit : entry.credit;
      const isDebit = entry.debit > 0; // money going out

      // Try to match against payments (by amount + date proximity)
      if (isDebit) {
        // Outgoing: match against vendor payments or expenses
        const payment = await this.prisma.payment.findFirst({
          where: {
            tenantId,
            direction: 'PAYMENT',
            amount: { gte: amount - 0.01, lte: amount + 0.01 },
            paymentDate: {
              gte: new Date(entry.transactionDate.getTime() - 3 * 24 * 60 * 60 * 1000),
              lte: new Date(entry.transactionDate.getTime() + 3 * 24 * 60 * 60 * 1000),
            },
            status: 'POSTED',
          },
        });

        if (payment) {
          await this.prisma.bankStatementEntry.update({
            where: { id: entry.id },
            data: { matchedPaymentId: payment.id, matchStatus: 'MATCHED' },
          });
          matched++;
          continue;
        }

        // Try expenses
        const expense = await this.prisma.expense.findFirst({
          where: {
            tenantId,
            cashAccountId,
            totalAmount: { gte: amount - 0.01, lte: amount + 0.01 },
            expenseDate: {
              gte: new Date(entry.transactionDate.getTime() - 3 * 24 * 60 * 60 * 1000),
              lte: new Date(entry.transactionDate.getTime() + 3 * 24 * 60 * 60 * 1000),
            },
            status: 'POSTED',
          },
        });

        if (expense) {
          await this.prisma.bankStatementEntry.update({
            where: { id: entry.id },
            data: { matchedExpenseId: expense.id, matchStatus: 'MATCHED' },
          });
          matched++;
          continue;
        }
      } else {
        // Incoming: match against customer receipts
        const payment = await this.prisma.payment.findFirst({
          where: {
            tenantId,
            direction: 'RECEIPT',
            amount: { gte: amount - 0.01, lte: amount + 0.01 },
            paymentDate: {
              gte: new Date(entry.transactionDate.getTime() - 3 * 24 * 60 * 60 * 1000),
              lte: new Date(entry.transactionDate.getTime() + 3 * 24 * 60 * 60 * 1000),
            },
            status: 'POSTED',
          },
        });

        if (payment) {
          await this.prisma.bankStatementEntry.update({
            where: { id: entry.id },
            data: { matchedPaymentId: payment.id, matchStatus: 'MATCHED' },
          });
          matched++;
        }
      }
    }

    return { totalEntries: entries.length, matched, unmatched: entries.length - matched };
  }

  // Manual match
  async manualMatch(tenantId: string, entryId: string, dto: { paymentId?: string; expenseId?: string }) {
    const entry = await this.prisma.bankStatementEntry.findUnique({
      where: { id: entryId },
      include: { statement: true },
    });
    if (!entry || entry.statement.tenantId !== tenantId) throw new NotFoundException('Entry not found');

    return this.prisma.bankStatementEntry.update({
      where: { id: entryId },
      data: {
        matchedPaymentId: dto.paymentId || null,
        matchedExpenseId: dto.expenseId || null,
        matchStatus: (dto.paymentId || dto.expenseId) ? 'MANUAL' : 'UNMATCHED',
      },
    });
  }

  // Unmatch
  async unmatch(tenantId: string, entryId: string) {
    const entry = await this.prisma.bankStatementEntry.findUnique({
      where: { id: entryId },
      include: { statement: true },
    });
    if (!entry || entry.statement.tenantId !== tenantId) throw new NotFoundException('Entry not found');

    return this.prisma.bankStatementEntry.update({
      where: { id: entryId },
      data: { matchedPaymentId: null, matchedExpenseId: null, matchStatus: 'UNMATCHED' },
    });
  }

  // List statements
  async findAll(tenantId: string, cashAccountId?: string) {
    const where: any = { tenantId };
    if (cashAccountId) where.cashAccountId = cashAccountId;
    return this.prisma.bankStatement.findMany({
      where,
      include: { entries: { orderBy: { transactionDate: 'desc' } } },
      orderBy: { importedAt: 'desc' },
    });
  }

  // Get statement with entries
  async findOne(tenantId: string, id: string) {
    const stmt = await this.prisma.bankStatement.findFirst({
      where: { id, tenantId },
      include: { entries: { orderBy: { transactionDate: 'asc' } } },
    });
    if (!stmt) throw new NotFoundException('Statement not found');
    return stmt;
  }

  // Reconciliation summary
  async reconciliationSummary(tenantId: string, statementId: string) {
    const stmt = await this.findOne(tenantId, statementId);
    const total = stmt.entries.length;
    const matched = stmt.entries.filter(e => e.matchStatus === 'MATCHED' || e.matchStatus === 'MANUAL').length;
    const unmatched = total - matched;
    const totalDebit = stmt.entries.reduce((s, e) => s + e.debit, 0);
    const totalCredit = stmt.entries.reduce((s, e) => s + e.credit, 0);
    const unmatchedDebit = stmt.entries.filter(e => e.matchStatus === 'UNMATCHED').reduce((s, e) => s + e.debit, 0);
    const unmatchedCredit = stmt.entries.filter(e => e.matchStatus === 'UNMATCHED').reduce((s, e) => s + e.credit, 0);

    return {
      statementId,
      total,
      matched,
      unmatched,
      totalDebit,
      totalCredit,
      unmatchedDebit,
      unmatchedCredit,
      reconciled: unmatched === 0,
    };
  }

  // Helpers
  private parseCsvLine(line: string): string[] {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (const char of line) {
      if (char === '"') { inQuotes = !inQuotes; }
      else if (char === ',' && !inQuotes) { result.push(current); current = ''; }
      else { current += char; }
    }
    result.push(current);
    return result;
  }

  private parseDate(str: string): Date | null {
    if (!str?.trim()) return null;
    const cleaned = str.trim();
    // ISO
    if (/^\d{4}-\d{2}-\d{2}/.test(cleaned)) return new Date(cleaned);
    // DD/MM/YYYY
    const parts = cleaned.split(/[\/\-\.]/);
    if (parts.length === 3) {
      const [a, b, c] = parts.map(Number);
      if (c > 1900) return new Date(c, b - 1, a);
      if (a > 1900) return new Date(a, b - 1, c);
    }
    return null;
  }
}
