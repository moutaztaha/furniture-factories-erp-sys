import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { GlSettingsService } from './gl-settings.service';

/**
 * Chart-of-accounts seeder for KSA tenants.
 *
 * Idempotent — safe to call on every login / tenant bootstrap. Only creates
 * missing codes, never overwrites existing accounts. Also pins the canonical
 * account codes onto `GeneralLedgerSettings` so every JE builder resolves
 * through the same single source of truth.
 */
@Injectable()
export class CoaSeedService {
  private readonly logger = new Logger(CoaSeedService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gl: GlSettingsService,
  ) {}

  /** Default KSA chart of accounts, bilingual English names (Arabic can be added via `accountNameAr` if we ever want one). */
  private static readonly COA: Array<{ code: string; name: string; type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE' }> = [
    // Assets (1000-1999)
    { code: '1000', name: 'Cash on Hand',                 type: 'ASSET' },
    { code: '1010', name: 'Bank — Main',                  type: 'ASSET' },
    { code: '1100', name: 'Accounts Receivable',          type: 'ASSET' },
    { code: '1200', name: 'Inventory',                    type: 'ASSET' },
    { code: '1210', name: 'Work in Process',              type: 'ASSET' },
    { code: '1220', name: 'Input VAT Recoverable',        type: 'ASSET' },
    { code: '1260', name: 'Employee Loans Receivable',    type: 'ASSET' },
    { code: '1500', name: 'Fixed Assets — Machinery',     type: 'ASSET' },
    { code: '1510', name: 'Fixed Assets — Vehicles',      type: 'ASSET' },
    { code: '1520', name: 'Fixed Assets — Furniture & Fixtures', type: 'ASSET' },
    { code: '1530', name: 'Fixed Assets — IT Equipment',        type: 'ASSET' },
    { code: '1540', name: 'Fixed Assets — Buildings',           type: 'ASSET' },
    { code: '1590', name: 'Accumulated Depreciation',     type: 'ASSET' },
    // Liabilities (2000-2999)
    { code: '2000', name: 'Accounts Payable',             type: 'LIABILITY' },
    { code: '2100', name: 'Wages Payable',                type: 'LIABILITY' },
    { code: '2110', name: 'GOSI Payable',                 type: 'LIABILITY' },
    { code: '2120', name: 'EOSB Provision',               type: 'LIABILITY' },
    { code: '2200', name: 'Output VAT Payable',           type: 'LIABILITY' },
    { code: '2300', name: 'Customer Deposits',            type: 'LIABILITY' },
    // Equity (3000-3999)
    { code: '3000', name: "Owner's Capital",              type: 'EQUITY' },
    { code: '3100', name: 'Opening Balance Equity',       type: 'EQUITY' },
    { code: '3200', name: 'Retained Earnings',            type: 'EQUITY' },
    // Revenue (4000-4999)
    { code: '4000', name: 'Sales Revenue',                type: 'REVENUE' },
    { code: '4100', name: 'Other Income',                 type: 'REVENUE' },
    // Expenses — direct (5000-5999)
    { code: '5000', name: 'Cost of Goods Sold',           type: 'EXPENSE' },
    { code: '5100', name: 'Inventory Variance',           type: 'EXPENSE' },
    { code: '5200', name: 'Wastage & Scrap',              type: 'EXPENSE' },
    // Expenses — operational (6000-6999)
    { code: '6000', name: 'Wages & Salaries',             type: 'EXPENSE' },
    { code: '6010', name: 'GOSI Employer Contribution',   type: 'EXPENSE' },
    { code: '6020', name: 'EOSB Expense',                 type: 'EXPENSE' },
    { code: '6100', name: 'Rent',                         type: 'EXPENSE' },
    { code: '6110', name: 'Utilities',                    type: 'EXPENSE' },
    { code: '6120', name: 'Fuel & Transport',             type: 'EXPENSE' },
    { code: '6130', name: 'Office Supplies',              type: 'EXPENSE' },
    { code: '6140', name: 'Maintenance & Repairs',        type: 'EXPENSE' },
    { code: '6150', name: 'Cleaning & Consumables',       type: 'EXPENSE' },
    { code: '6160', name: 'Professional Fees',            type: 'EXPENSE' },
    { code: '6170', name: 'Marketing',                    type: 'EXPENSE' },
    { code: '6180', name: 'Insurance',                    type: 'EXPENSE' },
    { code: '6190', name: 'Other Operating Expense',      type: 'EXPENSE' },
    { code: '6200', name: 'Depreciation Expense',         type: 'EXPENSE' },
  ];

  async seedForTenant(tenantId: string): Promise<{ created: number; skipped: number }> {
    let created = 0;
    let skipped = 0;

    for (const entry of CoaSeedService.COA) {
      const existing = await this.prisma.accountingAccount.findFirst({
        where: { tenantId, code: entry.code },
      });
      if (existing) {
        skipped++;
        continue;
      }
      await this.prisma.accountingAccount.create({
        data: {
          tenantId,
          code: entry.code,
          name: entry.name,
          type: entry.type,
          isActive: true,
        },
      });
      created++;
    }

    // Refresh GL settings so account-code overrides also reference the seed.
    await this.gl.getOrCreate(tenantId);

    this.logger.log(`COA seed for tenant ${tenantId}: created=${created}, skipped=${skipped}`);
    return { created, skipped };
  }

  /** Ensure seed runs on first request — safe to call from a middleware or on login. */
  async ensureSeeded(tenantId: string) {
    const count = await this.prisma.accountingAccount.count({ where: { tenantId } });
    if (count === 0) {
      await this.seedForTenant(tenantId);
    }
  }
}
