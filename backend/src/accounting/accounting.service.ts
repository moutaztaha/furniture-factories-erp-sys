import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAccountDto, UpdateAccountDto, CreateJournalEntryDto } from './accounting.dto';

@Injectable()
export class AccountingService {
  constructor(private prisma: PrismaService) {}

  // --------------------------------------------------------------------------
  // Accounts
  // --------------------------------------------------------------------------

  async findAllAccounts(tenantId: string) {
    return this.prisma.accountingAccount.findMany({
      where: { tenantId },
      orderBy: { code: 'asc' }
    });
  }

  async createAccount(tenantId: string, dto: CreateAccountDto) {
    const existing = await this.prisma.accountingAccount.findFirst({
      where: { tenantId, code: dto.code }
    });
    if (existing) throw new BadRequestException('Account code already exists');

    return this.prisma.accountingAccount.create({
      data: {
        tenantId,
        code: dto.code,
        name: dto.name,
        type: dto.type,
        isActive: true,
      }
    });
  }

  async updateAccount(tenantId: string, id: string, dto: UpdateAccountDto) {
    const account = await this.prisma.accountingAccount.findUnique({ where: { id } });
    if (!account || account.tenantId !== tenantId) throw new NotFoundException('Account not found');

    return this.prisma.accountingAccount.update({
      where: { id },
      data: {
        name: dto.name,
        type: dto.type,
        isActive: dto.isActive,
      }
    });
  }

  // --------------------------------------------------------------------------
  // Journal Entries
  // --------------------------------------------------------------------------

  async findAllJournalEntries(tenantId: string) {
    return this.prisma.accountingJournalEntry.findMany({
      where: { tenantId },
      include: {
        lines: {
          include: {
            account: true
          }
        }
      },
      orderBy: { postingDate: 'desc' }
    });
  }

  async createJournalEntry(tenantId: string, dto: CreateJournalEntryDto, sourceType: string = 'MANUAL', sourceId: string | null = null) {
    // Validate balance
    let totalDebit = 0;
    let totalCredit = 0;
    
    for (const line of dto.lines) {
      totalDebit += line.debit || 0;
      totalCredit += line.credit || 0;
    }

    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new BadRequestException('Journal entry is not balanced (Debits must equal Credits)');
    }

    // Fiscal period lock — reject posts inside a CLOSED period.
    const postingDate = dto.postingDate ? new Date(dto.postingDate) : new Date();
    const closedPeriod = await this.prisma.accountingPeriod.findFirst({
      where: {
        tenantId,
        status: 'CLOSED',
        startDate: { lte: postingDate },
        endDate: { gte: postingDate },
      },
    });
    if (closedPeriod) {
      throw new BadRequestException(
        `Period "${closedPeriod.name}" is closed (${closedPeriod.startDate.toISOString().slice(0, 10)} – ${closedPeriod.endDate.toISOString().slice(0, 10)}). Reopen the period or post to a later date.`,
      );
    }

    return this.prisma.accountingJournalEntry.create({
      data: {
        tenantId,
        reference: dto.reference,
        description: dto.description,
        sourceType,
        sourceId,
        postingDate,
        lines: {
          create: dto.lines.map(line => ({
            accountId: line.accountId,
            debit: line.debit || 0,
            credit: line.credit || 0,
            description: line.description
          }))
        }
      },
      include: {
        lines: true
      }
    });
  }
}
