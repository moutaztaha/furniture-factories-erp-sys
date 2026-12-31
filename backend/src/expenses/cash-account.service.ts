import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SequenceService } from '../common/sequence.service';
import { AccountingService } from '../accounting/accounting.service';
import { CreateCashAccountDto, CreateCashTransferDto } from './expenses.dto';

@Injectable()
export class CashAccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequence: SequenceService,
    private readonly accounting: AccountingService,
  ) {}

  async create(tenantId: string, dto: CreateCashAccountDto) {
    const openingBalance = dto.openingBalance || 0;
    return this.prisma.cashAccount.create({
      data: {
        tenantId,
        name: dto.name,
        type: dto.type,
        glAccountId: dto.glAccountId,
        openingBalance,
        currentBalance: openingBalance,
        custodianId: dto.custodianId,
      },
    });
  }

  async findAll(tenantId: string) {
    return this.prisma.cashAccount.findMany({
      where: { tenantId },
      orderBy: { name: 'asc' },
    });
  }

  async findOne(tenantId: string, id: string) {
    const account = await this.prisma.cashAccount.findFirst({
      where: { id, tenantId },
    });
    if (!account) throw new NotFoundException('Cash account not found');
    return account;
  }

  async createTransfer(tenantId: string, dto: CreateCashTransferDto, userId: string) {
    if (dto.fromAccountId === dto.toAccountId) {
      throw new BadRequestException('Cannot transfer to the same account');
    }

    const fromAccount = await this.findOne(tenantId, dto.fromAccountId);
    const toAccount = await this.findOne(tenantId, dto.toAccountId);

    if (fromAccount.currentBalance < dto.amount) {
      throw new BadRequestException('Insufficient balance in source account');
    }

    const transferNumber = await this.sequence.next(tenantId, 'CASH_TRANSFER');

    // Post JE: Dr To Account GL / Cr From Account GL
    const je = await this.accounting.createJournalEntry(
      tenantId,
      {
        reference: transferNumber,
        description: `Cash transfer ${transferNumber}: ${fromAccount.name} → ${toAccount.name}`,
        lines: [
          { accountId: toAccount.glAccountId, debit: dto.amount, credit: 0, description: `Transfer in from ${fromAccount.name}` },
          { accountId: fromAccount.glAccountId, debit: 0, credit: dto.amount, description: `Transfer out to ${toAccount.name}` },
        ],
      },
      'CASH_TRANSFER',
      undefined,
    );

    // Update balances
    await this.prisma.cashAccount.update({
      where: { id: dto.fromAccountId },
      data: { currentBalance: { decrement: dto.amount } },
    });
    await this.prisma.cashAccount.update({
      where: { id: dto.toAccountId },
      data: { currentBalance: { increment: dto.amount } },
    });

    // Create transfer record
    return this.prisma.cashTransfer.create({
      data: {
        tenantId,
        transferNumber,
        fromAccountId: dto.fromAccountId,
        toAccountId: dto.toAccountId,
        amount: dto.amount,
        transferDate: dto.transferDate ? new Date(dto.transferDate) : new Date(),
        notes: dto.notes,
        journalEntryId: je.id,
        createdById: userId,
      },
    });
  }

  async getStatement(tenantId: string, accountId: string, from?: string, to?: string) {
    const account = await this.findOne(tenantId, accountId);

    const dateFilter: any = {};
    if (from) dateFilter.gte = new Date(from);
    if (to) dateFilter.lte = new Date(to);

    // Get expenses paid from this account
    const expenses = await this.prisma.expense.findMany({
      where: {
        tenantId,
        cashAccountId: accountId,
        status: 'POSTED',
        ...(from || to ? { expenseDate: dateFilter } : {}),
      },
      orderBy: { expenseDate: 'desc' },
    });

    // Get transfers from this account
    const transfersOut = await this.prisma.cashTransfer.findMany({
      where: {
        tenantId,
        fromAccountId: accountId,
        ...(from || to ? { transferDate: dateFilter } : {}),
      },
      orderBy: { transferDate: 'desc' },
    });

    // Get transfers to this account
    const transfersIn = await this.prisma.cashTransfer.findMany({
      where: {
        tenantId,
        toAccountId: accountId,
        ...(from || to ? { transferDate: dateFilter } : {}),
      },
      orderBy: { transferDate: 'desc' },
    });

    // Build statement entries
    const entries: any[] = [];

    for (const exp of expenses) {
      entries.push({
        date: exp.expenseDate,
        type: 'EXPENSE',
        reference: exp.expenseNumber,
        description: exp.description,
        debit: exp.totalAmount,
        credit: 0,
      });
    }

    for (const t of transfersOut) {
      entries.push({
        date: t.transferDate,
        type: 'TRANSFER_OUT',
        reference: t.transferNumber,
        description: t.notes || 'Transfer out',
        debit: t.amount,
        credit: 0,
      });
    }

    for (const t of transfersIn) {
      entries.push({
        date: t.transferDate,
        type: 'TRANSFER_IN',
        reference: t.transferNumber,
        description: t.notes || 'Transfer in',
        debit: 0,
        credit: t.amount,
      });
    }

    // Sort by date descending
    entries.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    return {
      account,
      entries,
    };
  }
}
