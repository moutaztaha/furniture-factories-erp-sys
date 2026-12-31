import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AccountingService } from '../accounting/accounting.service';

export interface CreateFixedAssetDto {
  assetCode: string;
  name: string;
  nameAr?: string;
  category: string;
  acquisitionDate: string;
  acquisitionCost: number;
  residualValue?: number;
  usefulLifeMonths: number;
  depreciationMethod?: string;
  glAssetAccountId: string;
  glDepExpAccountId: string;
  glAccumDepAccountId: string;
  notes?: string;
}

export interface UpdateFixedAssetDto {
  name?: string;
  nameAr?: string;
  category?: string;
  notes?: string;
  glAssetAccountId?: string;
  glDepExpAccountId?: string;
  glAccumDepAccountId?: string;
}

export interface DisposeAssetDto {
  disposalDate: string;
  disposalAmount: number;
}

export interface DepreciationScheduleEntry {
  month: string;
  openingNBV: number;
  depreciation: number;
  accumulatedDep: number;
  closingNBV: number;
}

@Injectable()
export class FixedAssetsService {
  constructor(
    private prisma: PrismaService,
    private accountingService: AccountingService,
  ) {}

  // ─── Create Asset ─────────────────────────────────────────────────────────

  async create(tenantId: string, dto: CreateFixedAssetDto) {
    const residualValue = dto.residualValue || 0;
    const netBookValue = dto.acquisitionCost - residualValue;

    const asset = await this.prisma.fixedAsset.create({
      data: {
        tenantId,
        assetCode: dto.assetCode,
        name: dto.name,
        nameAr: dto.nameAr,
        category: dto.category,
        acquisitionDate: new Date(dto.acquisitionDate),
        acquisitionCost: dto.acquisitionCost,
        residualValue,
        usefulLifeMonths: dto.usefulLifeMonths,
        depreciationMethod: dto.depreciationMethod || 'STRAIGHT_LINE',
        glAssetAccountId: dto.glAssetAccountId,
        glDepExpAccountId: dto.glDepExpAccountId,
        glAccumDepAccountId: dto.glAccumDepAccountId,
        status: 'ACTIVE',
        accumulatedDep: 0,
        netBookValue,
        notes: dto.notes,
      },
    });

    // Post acquisition JE: Dr Fixed Asset / Cr Cash
    try {
      await this.accountingService.createJournalEntry(
        tenantId,
        {
          reference: `FA-ACQ-${asset.assetCode}`,
          description: `Acquisition of fixed asset: ${asset.name}`,
          postingDate: dto.acquisitionDate,
          lines: [
            { accountId: dto.glAssetAccountId, debit: dto.acquisitionCost, credit: 0, description: `Fixed asset: ${asset.name}` },
            { accountId: await this.resolveCashAccountId(tenantId), debit: 0, credit: dto.acquisitionCost, description: `Payment for asset: ${asset.name}` },
          ],
        },
        'FIXED_ASSET_ACQUISITION',
        asset.id,
      );
    } catch {
      // JE posting is best-effort; asset is still created
    }

    return asset;
  }

  // ─── List Assets ──────────────────────────────────────────────────────────

  async findAll(tenantId: string, category?: string, status?: string) {
    const where: any = { tenantId };
    if (category) where.category = category;
    if (status) where.status = status;
    return this.prisma.fixedAsset.findMany({
      where,
      orderBy: { assetCode: 'asc' },
    });
  }

  // ─── Get Single Asset ─────────────────────────────────────────────────────

  async findOne(tenantId: string, id: string) {
    const asset = await this.prisma.fixedAsset.findFirst({ where: { id, tenantId } });
    if (!asset) throw new NotFoundException('Fixed asset not found');
    return asset;
  }

  // ─── Update Asset (non-financial fields) ──────────────────────────────────

  async update(tenantId: string, id: string, dto: UpdateFixedAssetDto) {
    const asset = await this.findOne(tenantId, id);
    return this.prisma.fixedAsset.update({
      where: { id: asset.id },
      data: {
        name: dto.name,
        nameAr: dto.nameAr,
        category: dto.category,
        notes: dto.notes,
        glAssetAccountId: dto.glAssetAccountId,
        glDepExpAccountId: dto.glDepExpAccountId,
        glAccumDepAccountId: dto.glAccumDepAccountId,
      },
    });
  }

  // ─── Run Monthly Depreciation ─────────────────────────────────────────────

  async runDepreciation(tenantId: string, month: string) {
    // Validate month format YYYY-MM
    if (!/^\d{4}-\d{2}$/.test(month)) {
      throw new BadRequestException('Month must be in YYYY-MM format');
    }

    // Idempotency check
    const existingRun = await this.prisma.depreciationRun.findFirst({
      where: { tenantId, month },
    });
    if (existingRun) {
      throw new BadRequestException(`Depreciation already run for ${month}. Run ID: ${existingRun.id}`);
    }

    const monthEnd = this.getMonthEnd(month);

    // Get all active assets eligible for depreciation
    const assets = await this.prisma.fixedAsset.findMany({
      where: {
        tenantId,
        status: 'ACTIVE',
      },
    });

    const depEntries: Array<{ assetId: string; amount: number; glDepExpAccountId: string; glAccumDepAccountId: string }> = [];
    let totalAmount = 0;

    for (const asset of assets) {
      // Skip if already depreciated this month or later
      if (asset.lastDepDate && asset.lastDepDate >= monthEnd) continue;

      const depreciableAmount = asset.acquisitionCost - asset.residualValue;
      const remaining = depreciableAmount - asset.accumulatedDep;

      // Skip if fully depreciated
      if (remaining <= 0.01) {
        // Auto-mark as fully depreciated
        await this.prisma.fixedAsset.update({
          where: { id: asset.id },
          data: { status: 'FULLY_DEPRECIATED' },
        });
        continue;
      }

      // Straight-line monthly depreciation
      let monthlyDep = depreciableAmount / asset.usefulLifeMonths;

      // Cap at remaining depreciable amount
      if (monthlyDep > remaining) {
        monthlyDep = remaining;
      }

      const newAccumulatedDep = asset.accumulatedDep + monthlyDep;
      const newNBV = asset.acquisitionCost - newAccumulatedDep;
      const newStatus = (newAccumulatedDep >= depreciableAmount - 0.01) ? 'FULLY_DEPRECIATED' : 'ACTIVE';

      await this.prisma.fixedAsset.update({
        where: { id: asset.id },
        data: {
          accumulatedDep: newAccumulatedDep,
          netBookValue: newNBV,
          lastDepDate: monthEnd,
          status: newStatus,
        },
      });

      depEntries.push({
        assetId: asset.id,
        amount: monthlyDep,
        glDepExpAccountId: asset.glDepExpAccountId,
        glAccumDepAccountId: asset.glAccumDepAccountId,
      });
      totalAmount += monthlyDep;
    }

    // Post batch JE if there are entries
    let jeId: string | null = null;
    if (depEntries.length > 0) {
      // Group by GL accounts for a cleaner JE
      const grouped = this.groupDepEntries(depEntries);
      const lines: any[] = [];

      for (const g of grouped) {
        lines.push({ accountId: g.glDepExpAccountId, debit: g.amount, credit: 0, description: `Depreciation expense ${month}` });
        lines.push({ accountId: g.glAccumDepAccountId, debit: 0, credit: g.amount, description: `Accumulated depreciation ${month}` });
      }

      try {
        const je = await this.accountingService.createJournalEntry(
          tenantId,
          {
            reference: `DEP-${month}`,
            description: `Monthly depreciation for ${month}`,
            postingDate: monthEnd.toISOString().slice(0, 10),
            lines,
          },
          'DEPRECIATION_RUN',
          null,
        );
        jeId = je.id;
      } catch {
        // JE posting is best-effort
      }
    }

    // Create depreciation run record
    const run = await this.prisma.depreciationRun.create({
      data: {
        tenantId,
        month,
        totalAmount,
        assetCount: depEntries.length,
        jeId,
      },
    });

    return run;
  }

  // ─── Dispose Asset ────────────────────────────────────────────────────────

  async dispose(tenantId: string, id: string, dto: DisposeAssetDto) {
    const asset = await this.findOne(tenantId, id);

    if (asset.status === 'DISPOSED') {
      throw new BadRequestException('Asset is already disposed');
    }

    const gainLoss = dto.disposalAmount - asset.netBookValue;

    // Post disposal JE
    // Dr Cash (disposal amount)
    // Dr Accumulated Depreciation (accumulated dep)
    // Cr Fixed Asset (acquisition cost)
    // Dr/Cr Gain/Loss on Disposal
    const lines: any[] = [];
    const cashAccountId = await this.resolveCashAccountId(tenantId);

    // Dr Cash
    if (dto.disposalAmount > 0) {
      lines.push({ accountId: cashAccountId, debit: dto.disposalAmount, credit: 0, description: `Disposal proceeds: ${asset.name}` });
    }

    // Dr Accumulated Depreciation (reverse it)
    if (asset.accumulatedDep > 0) {
      lines.push({ accountId: asset.glAccumDepAccountId, debit: asset.accumulatedDep, credit: 0, description: `Reverse accum dep: ${asset.name}` });
    }

    // Cr Fixed Asset (full acquisition cost)
    lines.push({ accountId: asset.glAssetAccountId, debit: 0, credit: asset.acquisitionCost, description: `Dispose asset: ${asset.name}` });

    // Handle gain/loss
    if (Math.abs(gainLoss) > 0.01) {
      // For gain/loss, use Other Income (4100) for gain, Other Operating Expense (6190) for loss
      const gainLossAccountId = await this.resolveGainLossAccountId(tenantId, gainLoss > 0);
      if (gainLoss > 0) {
        // Gain: Credit
        lines.push({ accountId: gainLossAccountId, debit: 0, credit: gainLoss, description: `Gain on disposal: ${asset.name}` });
      } else {
        // Loss: Debit
        lines.push({ accountId: gainLossAccountId, debit: Math.abs(gainLoss), credit: 0, description: `Loss on disposal: ${asset.name}` });
      }
    }

    let disposalJeId: string | null = null;
    try {
      const je = await this.accountingService.createJournalEntry(
        tenantId,
        {
          reference: `FA-DISP-${asset.assetCode}`,
          description: `Disposal of fixed asset: ${asset.name}`,
          postingDate: dto.disposalDate,
          lines,
        },
        'FIXED_ASSET_DISPOSAL',
        asset.id,
      );
      disposalJeId = je.id;
    } catch {
      // JE posting is best-effort
    }

    return this.prisma.fixedAsset.update({
      where: { id: asset.id },
      data: {
        status: 'DISPOSED',
        disposalDate: new Date(dto.disposalDate),
        disposalAmount: dto.disposalAmount,
        disposalJeId,
      },
    });
  }

  // ─── Depreciation Schedule ────────────────────────────────────────────────

  async getSchedule(tenantId: string, id: string): Promise<DepreciationScheduleEntry[]> {
    const asset = await this.findOne(tenantId, id);
    const schedule: DepreciationScheduleEntry[] = [];

    const depreciableAmount = asset.acquisitionCost - asset.residualValue;
    const monthlyDep = depreciableAmount / asset.usefulLifeMonths;

    let accDep = 0;
    const startDate = new Date(asset.acquisitionDate);

    for (let i = 0; i < asset.usefulLifeMonths; i++) {
      const monthDate = new Date(startDate.getFullYear(), startDate.getMonth() + i + 1, 1);
      const monthStr = `${monthDate.getFullYear()}-${String(monthDate.getMonth() + 1).padStart(2, '0')}`;

      const openingNBV = asset.acquisitionCost - accDep;
      let dep = monthlyDep;
      if (accDep + dep > depreciableAmount) {
        dep = depreciableAmount - accDep;
      }
      accDep += dep;
      const closingNBV = asset.acquisitionCost - accDep;

      schedule.push({
        month: monthStr,
        openingNBV: Math.round(openingNBV * 100) / 100,
        depreciation: Math.round(dep * 100) / 100,
        accumulatedDep: Math.round(accDep * 100) / 100,
        closingNBV: Math.round(closingNBV * 100) / 100,
      });

      if (accDep >= depreciableAmount - 0.01) break;
    }

    return schedule;
  }

  // ─── Asset Register Report ────────────────────────────────────────────────

  async getRegister(tenantId: string) {
    const assets = await this.prisma.fixedAsset.findMany({
      where: { tenantId },
      orderBy: { category: 'asc' },
    });

    const categories = ['MACHINERY', 'VEHICLES', 'FURNITURE', 'IT_EQUIPMENT', 'BUILDING'];
    const register = categories.map(cat => {
      const catAssets = assets.filter(a => a.category === cat);
      return {
        category: cat,
        assetCount: catAssets.length,
        totalCost: catAssets.reduce((s, a) => s + a.acquisitionCost, 0),
        totalAccumDep: catAssets.reduce((s, a) => s + a.accumulatedDep, 0),
        totalNBV: catAssets.reduce((s, a) => s + a.netBookValue, 0),
      };
    }).filter(r => r.assetCount > 0);

    const totals = {
      assetCount: assets.length,
      totalCost: assets.reduce((s, a) => s + a.acquisitionCost, 0),
      totalAccumDep: assets.reduce((s, a) => s + a.accumulatedDep, 0),
      totalNBV: assets.reduce((s, a) => s + a.netBookValue, 0),
    };

    return { categories: register, totals };
  }

  // ─── List Depreciation Runs ───────────────────────────────────────────────

  async getDepreciationRuns(tenantId: string) {
    return this.prisma.depreciationRun.findMany({
      where: { tenantId },
      orderBy: { month: 'desc' },
    });
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private getMonthEnd(month: string): Date {
    const [year, mon] = month.split('-').map(Number);
    // Last day of the month
    return new Date(year, mon, 0, 23, 59, 59);
  }

  private groupDepEntries(entries: Array<{ amount: number; glDepExpAccountId: string; glAccumDepAccountId: string }>) {
    const map = new Map<string, { glDepExpAccountId: string; glAccumDepAccountId: string; amount: number }>();
    for (const e of entries) {
      const key = `${e.glDepExpAccountId}|${e.glAccumDepAccountId}`;
      const existing = map.get(key);
      if (existing) {
        existing.amount += e.amount;
      } else {
        map.set(key, { glDepExpAccountId: e.glDepExpAccountId, glAccumDepAccountId: e.glAccumDepAccountId, amount: e.amount });
      }
    }
    return Array.from(map.values());
  }

  private async resolveCashAccountId(tenantId: string): Promise<string> {
    // Try to find cash account (code 1000)
    const account = await this.prisma.accountingAccount.findFirst({
      where: { tenantId, code: '1000', isActive: true },
    });
    if (account) return account.id;
    // Fallback to bank (code 1010)
    const bank = await this.prisma.accountingAccount.findFirst({
      where: { tenantId, code: '1010', isActive: true },
    });
    if (bank) return bank.id;
    throw new BadRequestException('No cash or bank account found. Please seed the Chart of Accounts first.');
  }

  private async resolveGainLossAccountId(tenantId: string, isGain: boolean): Promise<string> {
    // Gain → Other Income (4100), Loss → Other Operating Expense (6190)
    const code = isGain ? '4100' : '6190';
    const account = await this.prisma.accountingAccount.findFirst({
      where: { tenantId, code, isActive: true },
    });
    if (account) return account.id;
    throw new BadRequestException(`Account ${code} not found. Please seed the Chart of Accounts first.`);
  }
}
