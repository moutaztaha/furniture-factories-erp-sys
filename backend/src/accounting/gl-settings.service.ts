import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Stage 1 — canonical GL settings + account-code resolver.
 *
 * Every JE-emitting service should call `getOrCreate(tenantId)` once and then
 * use `resolveAccount(code)` helpers instead of hard-coding account names.
 * Keeps the chart of accounts changeable per tenant without touching code.
 */
@Injectable()
export class GlSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Default KSA-aware codes (used when a setting row has no override). */
  private static readonly DEFAULTS = {
    ar:                   '1100', // Accounts Receivable
    ap:                   '2000', // Accounts Payable
    cash:                 '1000', // Cash on Hand
    bank:                 '1010', // Bank — Main
    inventory:            '1200', // Inventory
    wip:                  '1210', // Work in Process
    cogs:                 '5000', // Cost of Goods Sold
    salesRevenue:         '4000', // Sales Revenue
    outputVat:            '2200', // Output VAT Payable
    inputVat:             '1220', // Input VAT Recoverable
    inventoryVariance:    '5100', // Inventory Variance
    openingBalanceEquity: '3100', // Opening Balance Equity
  };

  async getOrCreate(tenantId: string) {
    const existing = await this.prisma.generalLedgerSettings.findUnique({ where: { tenantId } });
    if (existing) return existing;
    return this.prisma.generalLedgerSettings.create({
      data: { tenantId },
    });
  }

  async update(
    tenantId: string,
    dto: Partial<{
      wipMode: 'WIP' | 'DIRECT_COGS';
      defaultVatRate: number;
      expenseApprovalThreshold: number;
      arAccountCode: string | null;
      apAccountCode: string | null;
      cashAccountCode: string | null;
      bankAccountCode: string | null;
      inventoryAccountCode: string | null;
      wipAccountCode: string | null;
      cogsAccountCode: string | null;
      salesRevenueCode: string | null;
      outputVatCode: string | null;
      inputVatCode: string | null;
      inventoryVarianceCode: string | null;
      openingBalanceEquityCode: string | null;
    }>,
  ) {
    await this.getOrCreate(tenantId);
    if (dto.wipMode && !['WIP', 'DIRECT_COGS'].includes(dto.wipMode)) {
      throw new BadRequestException(`wipMode must be WIP or DIRECT_COGS`);
    }
    return this.prisma.generalLedgerSettings.update({
      where: { tenantId },
      data: dto as any,
    });
  }

  /**
   * Resolve a canonical code to an actual AccountingAccount row.
   * Throws NotFoundException when the chart of accounts hasn't been seeded —
   * Stage 3 will seed on first access; until then, accounting-aware writes
   * should bubble this up so the caller can either skip or prompt the user.
   */
  async resolveAccount(
    tenantId: string,
    slot: keyof typeof GlSettingsService.DEFAULTS,
  ): Promise<{ id: string; code: string; name: string; type: string }> {
    const settings = await this.getOrCreate(tenantId);
    const fieldMap: Record<string, string> = {
      ar: 'arAccountCode',
      ap: 'apAccountCode',
      cash: 'cashAccountCode',
      bank: 'bankAccountCode',
      inventory: 'inventoryAccountCode',
      wip: 'wipAccountCode',
      cogs: 'cogsAccountCode',
      salesRevenue: 'salesRevenueCode',
      outputVat: 'outputVatCode',
      inputVat: 'inputVatCode',
      inventoryVariance: 'inventoryVarianceCode',
      openingBalanceEquity: 'openingBalanceEquityCode',
    };
    const code = (settings as any)[fieldMap[slot]] || GlSettingsService.DEFAULTS[slot];
    const account = await this.prisma.accountingAccount.findFirst({
      where: { tenantId, code, isActive: true },
    });
    if (!account) {
      throw new NotFoundException(
        `Accounting account not found for slot '${slot}' (code ${code}). Seed the chart of accounts first (Settings → Accounting → Seed Default COA).`,
      );
    }
    return { id: account.id, code: account.code, name: account.name, type: account.type };
  }

  /** Non-throwing variant — returns null when the account is missing. */
  async tryResolveAccount(
    tenantId: string,
    slot: keyof typeof GlSettingsService.DEFAULTS,
  ): Promise<{ id: string; code: string; name: string; type: string } | null> {
    try {
      return await this.resolveAccount(tenantId, slot);
    } catch {
      return null;
    }
  }
}
