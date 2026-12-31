import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SequenceService } from '../common/sequence.service';
import { AccountingService } from '../accounting/accounting.service';
import { GlSettingsService } from '../accounting/gl-settings.service';
import { CreateExpenseDto } from './expenses.dto';

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequence: SequenceService,
    private readonly accounting: AccountingService,
    private readonly glSettings: GlSettingsService,
  ) {}

  async create(tenantId: string, dto: CreateExpenseDto, userId: string) {
    const expenseNumber = await this.sequence.next(tenantId, 'EXPENSE');

    // Validate category
    const category = await this.prisma.expenseCategory.findFirst({
      where: { id: dto.categoryId, tenantId },
    });
    if (!category) throw new BadRequestException('Invalid expense category');

    // Compute VAT
    const vatRate = dto.vatRate ?? category.vatDefault ?? 0;
    const vatAmount = Math.round(dto.amount * (vatRate / 100) * 100) / 100;
    const totalAmount = Math.round((dto.amount + vatAmount) * 100) / 100;

    // Determine if approval is required
    const glSettings = await this.glSettings.getOrCreate(tenantId);
    const threshold = category.approvalThreshold ?? (glSettings as any).expenseApprovalThreshold ?? 0;
    const approvalRequired = threshold > 0 && totalAmount >= threshold;

    // If no approval required, auto-approve
    const status = approvalRequired ? 'PENDING' : 'APPROVED';

    const expense = await this.prisma.expense.create({
      data: {
        tenantId,
        expenseNumber,
        expenseDate: dto.expenseDate ? new Date(dto.expenseDate) : new Date(),
        categoryId: dto.categoryId,
        description: dto.description,
        vendorName: dto.vendorName,
        paymentMethod: dto.paymentMethod,
        cashAccountId: dto.cashAccountId,
        creditorName: dto.creditorName,
        amount: dto.amount,
        vatRate,
        vatAmount,
        totalAmount,
        costCentreId: dto.costCentreId,
        receiptPath: dto.receiptPath,
        status,
        approvalRequired,
        createdById: userId,
      },
    });

    // If auto-approved, post JE immediately
    if (status === 'APPROVED') {
      return this.postExpenseJE(tenantId, expense);
    }

    return expense;
  }

  async approve(tenantId: string, id: string, userId: string) {
    const expense = await this.prisma.expense.findFirst({
      where: { id, tenantId },
    });
    if (!expense) throw new NotFoundException('Expense not found');
    if (expense.status !== 'PENDING') {
      throw new BadRequestException(`Cannot approve expense in status ${expense.status}`);
    }

    const updated = await this.prisma.expense.update({
      where: { id },
      data: {
        status: 'APPROVED',
        approvedById: userId,
        approvedAt: new Date(),
      },
    });

    return this.postExpenseJE(tenantId, updated);
  }

  async reject(tenantId: string, id: string, userId: string, reason: string) {
    const expense = await this.prisma.expense.findFirst({
      where: { id, tenantId },
    });
    if (!expense) throw new NotFoundException('Expense not found');
    if (expense.status !== 'PENDING') {
      throw new BadRequestException(`Cannot reject expense in status ${expense.status}`);
    }

    return this.prisma.expense.update({
      where: { id },
      data: {
        status: 'REJECTED',
        rejectedReason: reason,
      },
    });
  }

  async findAll(tenantId: string, status?: string) {
    const where: any = { tenantId };
    if (status) where.status = status;

    return this.prisma.expense.findMany({
      where,
      orderBy: { expenseDate: 'desc' },
    });
  }

  async findOne(tenantId: string, id: string) {
    const expense = await this.prisma.expense.findFirst({
      where: { id, tenantId },
    });
    if (!expense) throw new NotFoundException('Expense not found');
    return expense;
  }

  /**
   * Post the journal entry for an approved expense.
   * JE rules:
   *   Dr Expense GL (net amount)
   *   Dr Input VAT (if vatRate > 0)
   *   Cr Cash Account GL (if CASH/BANK) or Cr AP (if CREDIT)
   */
  private async postExpenseJE(tenantId: string, expense: any) {
    // Get category to find expense GL account
    const category = await this.prisma.expenseCategory.findFirst({
      where: { id: expense.categoryId, tenantId },
    });
    if (!category) throw new BadRequestException('Category not found for JE posting');

    const lines: any[] = [];

    // Dr Expense account (net amount)
    lines.push({
      accountId: category.glAccountId,
      debit: expense.amount,
      credit: 0,
      description: expense.description,
    });

    // Dr Input VAT (if applicable)
    if (expense.vatAmount > 0) {
      const inputVat = await this.glSettings.tryResolveAccount(tenantId, 'inputVat');
      if (inputVat) {
        lines.push({
          accountId: inputVat.id,
          debit: expense.vatAmount,
          credit: 0,
          description: `VAT on ${expense.expenseNumber}`,
        });
      }
    }

    // Cr — depends on payment method
    if (expense.paymentMethod === 'CREDIT') {
      // Credit AP
      const ap = await this.glSettings.tryResolveAccount(tenantId, 'ap');
      if (!ap) throw new BadRequestException('AP account not found — seed COA first');
      lines.push({
        accountId: ap.id,
        debit: 0,
        credit: expense.totalAmount,
        description: `Payable for ${expense.expenseNumber}`,
      });
    } else {
      // CASH or BANK — credit the cash account GL
      if (!expense.cashAccountId) {
        throw new BadRequestException('Cash account is required for CASH/BANK payment method');
      }
      const cashAccount = await this.prisma.cashAccount.findFirst({
        where: { id: expense.cashAccountId, tenantId },
      });
      if (!cashAccount) throw new BadRequestException('Cash account not found');

      lines.push({
        accountId: cashAccount.glAccountId,
        debit: 0,
        credit: expense.totalAmount,
        description: `Paid from ${cashAccount.name}`,
      });

      // Decrement cash account balance
      await this.prisma.cashAccount.update({
        where: { id: expense.cashAccountId },
        data: { currentBalance: { decrement: expense.totalAmount } },
      });
    }

    const je = await this.accounting.createJournalEntry(
      tenantId,
      {
        reference: expense.expenseNumber,
        description: `Expense: ${expense.description}`,
        lines,
      },
      'EXPENSE',
      expense.id,
    );

    // Update expense with JE reference and status POSTED
    return this.prisma.expense.update({
      where: { id: expense.id },
      data: {
        journalEntryId: je.id,
        status: 'POSTED',
      },
    });
  }
}
