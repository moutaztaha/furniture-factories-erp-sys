import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreatePreCalculatedOrderDto,
  CreatePreCalculatedOrderItemDto,
  SubstitutionChoiceDto,
  UpdatePreCalculatedOrderDto,
} from './precalculated-orders.dto';
import { ProductConfigService } from '../product-config/product-config.service';
import { CuttingService } from '../cutting/cutting.service';
import { InventoryService } from '../inventory/inventory.service';
import { FinancialsService } from '../financials/financials.service';
import { SequenceService } from '../common/sequence.service';
import { evaluateFormula } from '../bom/formula-evaluator';
import { BomRulesService } from '../bom-rules/bom-rules.service';
import { LaborRatesService } from '../bom-rules/labor-rates.service';
import { SheetFitCheckerService } from '../bom-rules/sheet-fit-checker.service';
import { ThicknessSubstituterService } from '../bom-rules/thickness-substituter.service';
import { SettingsService } from '../settings/settings.service';
import { BomPreviewRow, FitCheckResult, ThicknessSubResult } from '../bom-rules/bom-rules.types';

/**
 * Deterministic JSON serializer used by the nesting cache hash. Sorts object
 * keys recursively so semantically-equivalent objects produce identical hashes
 * regardless of property order. Arrays preserve order (we treat sequence as
 * meaningful for substitutions and similar lists).
 */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map((v) => stableStringify(v)).join(',') + ']';
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(obj[k])).join(',') + '}';
}

@Injectable()
export class PreCalculatedOrdersService {
  private readonly logger = new Logger(PreCalculatedOrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly productConfigService: ProductConfigService,
    private readonly cuttingService: CuttingService,
    private readonly bomRules: BomRulesService,
    private readonly laborRates: LaborRatesService,
    private readonly sheetFit: SheetFitCheckerService,
    private readonly thickSub: ThicknessSubstituterService,
    private readonly inventory: InventoryService,
    private readonly financials: FinancialsService,
    private readonly sequence: SequenceService,
    private readonly settings: SettingsService,
  ) {}

  async previewCost(dto: CreatePreCalculatedOrderItemDto, tenantId: string) {
    const mergedParams = this.mergeParameters(dto);
    const itemOptions = this.buildOptions(dto);
    const quantity = dto.quantity ?? 1;
    const profitPct = dto.profitPct ?? 30;
    const wastePct = dto.wastePct ?? 10;
    const overheadCost = dto.overheadCost ?? 0;

    const [summary, rawRows] = await Promise.all([
      this.productConfigService.generateConfigurationSummary(
        tenantId,
        dto.modelId,
        mergedParams,
        dto.options ?? {},
      ),
      this.generatePreviewBom(tenantId, dto.modelId, quantity, mergedParams, itemOptions),
    ]);

    // ── BOM-rules checks (sheet fit + thickness substitute) ──────────────
    const settings = await this.bomRules.getOrCreateSettings(tenantId);
    const [fitChecks, thicknessChecks] = await Promise.all([
      this.sheetFit.check(tenantId, rawRows as BomPreviewRow[], settings),
      this.thickSub.suggest(tenantId, rawRows as BomPreviewRow[], settings),
    ]);
    const substitutionsApplied = dto.substitutions ?? [];
    const effectiveRows = await this.applySubstitutions(rawRows, substitutionsApplied, tenantId);

    // ── Resolve sheet-pooling + edge-band trim from tenant settings,
    //    with optional per-item override on the DTO. (parametric-bom-cost §6) ──
    const opSettings = (await this.settings.getForTenant(tenantId)).operations || ({} as any);
    const sheetWastePolicy =
      dto.sheetWastePolicy ?? opSettings.sheetWastePolicy ?? 'POOL_BY_COLOR_WITHIN_ORDER';
    const edgeBandTrimCmPerSide = Number.isFinite(opSettings.edgeBandTrimCmPerSide)
      ? Number(opSettings.edgeBandTrimCmPerSide)
      : 6;

    const costing = await this.costBomRows(tenantId, effectiveRows, {
      wastePct,
      overheadCost,
      quantity,
      profitPct,
      sheetWastePolicy,
      edgeBandTrimCmPerSide,
    });

    const unresolved = this.unresolvedBlockers(fitChecks, substitutionsApplied);
    const canPost = unresolved.length === 0;

    return {
      modelId: dto.modelId,
      quantity,
      summary: summary.summary,
      summaryJson: summary.summaryJson,
      bomRows: effectiveRows,
      fitChecks,
      thicknessChecks,
      substitutionsApplied,
      canPost,
      blockingReason: canPost
        ? undefined
        : 'One or more parts do not fit any available sheet and no substitute has been selected.',
      ...costing,
    };
  }

  /**
   * Calculates exact sheet cost using the cutting optimizer's dry-run nesting.
   * Returns the same cost structure as previewCost, but with exact sheet counts
   * replacing the area-based estimate for panel materials.
   */
  async calculateExactSheetCost(dto: CreatePreCalculatedOrderItemDto, tenantId: string) {
    const mergedParams = this.mergeParameters(dto);
    const itemOptions = this.buildOptions(dto);
    const quantity = dto.quantity ?? 1;
    const profitPct = dto.profitPct ?? 30;
    const overheadCost = dto.overheadCost ?? 0;

    // Resolve trim allowance once so edge-band lines use the same value as
    // the estimate path. Defaults to 6 cm per edged side.
    const opSettings = (await this.settings.getForTenant(tenantId)).operations || ({} as any);
    const edgeBandTrimCmPerSide = Number.isFinite(opSettings.edgeBandTrimCmPerSide)
      ? Number(opSettings.edgeBandTrimCmPerSide)
      : 6;

    // Generate BOM rows
    const bomRows = await this.generatePreviewBom(tenantId, dto.modelId, quantity, mergedParams, itemOptions);

    // Run dry-run nesting to get exact sheet counts
    const sheetData = await this.cuttingService.dryRunNesting(bomRows, tenantId);

    // Build a map of materialId -> exact sheet cost from nesting
    const exactSheetCostMap = new Map<string, { sheetCount: number; totalCost: number; wastePct: number }>();
    for (const sd of sheetData) {
      const existing = exactSheetCostMap.get(sd.materialId);
      if (existing) {
        existing.sheetCount += sd.sheetCount;
        existing.totalCost += sd.totalSheetCost;
        existing.wastePct = Math.max(existing.wastePct, sd.wastePct);
      } else {
        exactSheetCostMap.set(sd.materialId, {
          sheetCount: sd.sheetCount,
          totalCost: sd.totalSheetCost,
          wastePct: sd.wastePct,
        });
      }
    }

    // Recalculate costs using exact sheet data for panels, keep other costs as-is
    const materialIds = [...new Set(bomRows.map((row: any) => row.materialId).filter(Boolean))];
    const materials = await this.prisma.material.findMany({
      where: { tenantId, id: { in: materialIds as string[] } },
      include: { sheetSizes: { orderBy: [{ priority: 'asc' }, { widthCm: 'asc' }] } },
    });
    const materialMap = new Map(materials.map((m) => [m.id, m]));

    const materialLines: any[] = [];
    let materialCost = 0;
    let edgeCost = 0;
    let accessoryCost = 0;
    let metalCost = 0;

    // Track which materials have exact sheet costs
    const processedSheetMaterials = new Set<string>();

    for (const row of bomRows as any[]) {
      if (!row.materialId) continue;
      const material = materialMap.get(row.materialId) || row.material;
      const unitCost = Number(material?.currentCost || material?.defaultCost || 0);

      // For panel parts with exact sheet data, use the nesting result
      if (row.width > 0 && row.height > 0 && row.partType !== 'METAL' && !row.isAccessory) {
        const exactData = exactSheetCostMap.get(row.materialId);
        if (exactData && !processedSheetMaterials.has(row.materialId)) {
          // Use exact sheet cost from nesting (processed once per material)
          processedSheetMaterials.add(row.materialId);
          materialCost += exactData.totalCost;
          materialLines.push({
            materialId: row.materialId,
            materialCode: material?.code,
            materialName: material?.name,
            partName: `All ${material?.name || 'panel'} parts (exact nesting)`,
            required: exactData.sheetCount,
            unit: 'sheet',
            unitCost: exactData.totalCost / Math.max(1, exactData.sheetCount),
            lineCost: exactData.totalCost,
            isExact: true,
            wastePct: exactData.wastePct,
            costMode: 'SHEET_EXACT',
          });
        }
        // Skip per-row panel cost (already covered by exact data above)
      } else {
        // Accessories, metal parts — same logic as estimate
        const required = row.quantity * Number(material?.bomToStock || 1);
        const lineCost = required * unitCost;
        let costMode: 'METAL' | 'ACCESSORY' | 'FLAT' = 'FLAT';
        if (row.partType === 'METAL') {
          metalCost += lineCost;
          costMode = 'METAL';
        } else if (row.isAccessory) {
          accessoryCost += lineCost;
          costMode = 'ACCESSORY';
        } else {
          materialCost += lineCost;
        }

        materialLines.push({
          materialId: row.materialId,
          materialCode: material?.code,
          materialName: material?.name || row.partName,
          partName: row.partName,
          required,
          unit: material?.bomUnit || material?.unit || 'pcs',
          unitCost,
          lineCost,
          costMode,
        });
      }

      // Edge banding cost (matches estimate path: includes 6 cm per-side trim)
      if (row.edgeBandMaterialId && row.edgeBandMaterial && row.width > 0 && row.height > 0) {
        const ebMaterial = materialMap.get(row.edgeBandMaterialId) || row.edgeBandMaterial;
        const ebUnitCost = Number(ebMaterial?.currentCost || ebMaterial?.defaultCost || 0);
        const linearMeters = this.edgeBandMetersWithTrim(row, edgeBandTrimCmPerSide);
        const ebLineCost = linearMeters * ebUnitCost * Number(ebMaterial?.bomToStock || 1);
        edgeCost += ebLineCost;
        materialLines.push({
          materialId: row.edgeBandMaterialId,
          materialCode: ebMaterial?.code,
          materialName: ebMaterial?.name,
          partName: `${row.partName} edge band`,
          required: linearMeters,
          unit: ebMaterial?.bomUnit || ebMaterial?.unit || 'm',
          unitCost: ebUnitCost,
          lineCost: ebLineCost,
          costMode: 'M2',
        });
      }
    }

    const overheadTotal = overheadCost * quantity;

    // Labor for exact mode — same formula as estimate, including trim.
    let laborTotal = 0;
    const settings = await this.bomRules.getOrCreateSettings(tenantId);
    const defaultRate = await this.laborRates.getActiveRateByCode(tenantId, settings.defaultLaborRateCode);
    const hourlyRate = defaultRate?.costPerHour ?? 0;
    if (hourlyRate > 0) {
      for (const row of bomRows as any[]) {
        if (row.isAccessory) continue;
        const minPerUnit = Number(row.laborMinutesPerUnit || 0);
        const minEbPerMeter = Number(row.laborEdgeBandMinutesPerMeter || 0);
        const minAssembly = Number(row.laborAssemblyMinutesPerUnit || 0);
        const ebMetersWithTrim = row.width > 0 && row.height > 0
          ? this.edgeBandMetersWithTrim(row, edgeBandTrimCmPerSide) / Math.max(1, Number(row.quantity || 1))
          : 0;
        const minutesPerUnit = minPerUnit + ebMetersWithTrim * minEbPerMeter + minAssembly;
        if (minutesPerUnit > 0) {
          laborTotal += (minutesPerUnit / 60) * hourlyRate * Number(row.quantity || 0);
        }
      }
    }

    const lineCost = materialCost + edgeCost + accessoryCost + metalCost + laborTotal + overheadTotal;
    const estimatedUnitCost = quantity > 0 ? lineCost / quantity : lineCost;
    const sellingPrice = estimatedUnitCost * (1 + profitPct / 100);
    const lineTotal = sellingPrice * quantity;
    const marginPct = lineTotal > 0 ? ((lineTotal - lineCost) / lineTotal) * 100 : 0;

    // Build a materialPools[] mirror of the estimate path so the UI can render
    // both with the same component. computedFrom: 'NESTED' tells the UI this
    // pool came from real guillotine nesting, not area math.
    const nestedAt = new Date().toISOString();
    const materialPools = sheetData.map((sd: any) => ({
      materialId: sd.materialId,
      materialCode: sd.materialCode,
      materialName: sd.materialName,
      thickness: sd.thickness,
      sheetWidthMm: sd.sheetWidth,
      sheetHeightMm: sd.sheetHeight,
      sheetAreaM2: Number(((sd.sheetWidth * sd.sheetHeight) / 1_000_000).toFixed(4)),
      sheetsRequired: sd.sheetCount,
      totalAreaM2: Number((sd.usedArea / 1_000_000).toFixed(4)),
      costPerSheet: sd.costPerSheet,
      totalCost: Number(sd.totalSheetCost.toFixed(2)),
      wastePct: Number((sd.wastePct ?? 0).toFixed(2)),
      computedFrom: 'NESTED',
      nestedAt,
    }));

    return {
      materialCost,
      edgeCost,
      accessoryCost,
      metalCost,
      laborCost: laborTotal,
      overheadCost: overheadTotal,
      estimatedUnitCost,
      sellingPrice,
      lineCost,
      lineTotal,
      profitPct,
      marginPct,
      wastePct: 0, // Not applicable — exact waste is per-material in sheetData
      materialLines,
      materialPools,
      exactSheetData: sheetData,
      isExact: true,
      nestedAt,
      breakdown: {
        materialTotal: materialCost,
        edgeTotal: edgeCost,
        accessoryTotal: accessoryCost,
        metalTotal: metalCost,
        laborTotal,
        overheadTotal,
        costTotal: lineCost,
        marginAmount: lineTotal - lineCost,
        sellingTotal: lineTotal,
      },
    };
  }

  async list(tenantId: string, filters?: { createdById?: string; status?: string; search?: string }) {
    const where: any = { tenantId };
    if (filters?.createdById) {
      where.createdById = filters.createdById;
    }
    if (filters?.status && filters.status !== 'ALL') {
      where.status = filters.status;
    }
    if (filters?.search) {
      where.OR = [
        { orderNumber: { contains: filters.search, mode: 'insensitive' } },
        { clientName: { contains: filters.search, mode: 'insensitive' } },
        { salesRep: { contains: filters.search, mode: 'insensitive' } },
      ];
    }
    return this.prisma.preCalculatedOrder.findMany({
      where,
      include: {
        items: {
          include: { model: true },
          orderBy: { createdAt: 'asc' },
        },
        postedOrder: { select: { id: true, orderNumber: true, status: true } },
        createdBy: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(dto: CreatePreCalculatedOrderDto, tenantId: string, userId: string) {
    const draftNumber = dto.orderNumber?.trim() || (await this.sequence.next(tenantId, 'PCO_DRAFT'));
    const customerId = await this.pickOrCreateCustomer(tenantId, {
      customerId: dto.customerId,
      name: dto.clientName,
      phone: dto.clientMobile,
      address: dto.clientAddress,
    });
    return this.prisma.preCalculatedOrder.create({
      data: {
        tenantId,
        orderNumber: draftNumber,
        customerId: customerId || undefined,
        clientName: dto.clientName,
        clientMobile: dto.clientMobile,
        clientAddress: dto.clientAddress,
        salesRep: dto.salesRep,
        quoteNumber: dto.quoteNumber,
        orderDate: new Date(dto.orderDate),
        dueDate: new Date(dto.dueDate),
        priority: dto.priority ?? 'MEDIUM',
        notes: dto.notes,
        createdById: userId,
      },
      include: {
        items: true,
        createdBy: { select: { id: true, name: true } },
        customer: true,
      },
    });
  }

  /**
   * Pick an existing customer or create a new one.
   * Match precedence: explicit customerId > (name, phone) > name only.
   * Returns null when name is missing so we fall back to the free-text clientName.
   */
  private async pickOrCreateCustomer(
    tenantId: string,
    input: { customerId?: string; name?: string; phone?: string; address?: string },
  ): Promise<string | null> {
    if (input.customerId) {
      const existing = await this.prisma.customer.findFirst({
        where: { id: input.customerId, tenantId },
      });
      if (existing) return existing.id;
    }
    if (!input.name?.trim()) return null;

    const matchByPhone = input.phone?.trim()
      ? await this.prisma.customer.findFirst({
          where: { tenantId, phone: input.phone.trim(), name: input.name.trim() },
        })
      : null;
    if (matchByPhone) return matchByPhone.id;

    const matchByName = await this.prisma.customer.findFirst({
      where: { tenantId, name: input.name.trim() },
    });
    if (matchByName) return matchByName.id;

    const created = await this.prisma.customer.create({
      data: {
        tenantId,
        name: input.name.trim(),
        phone: input.phone?.trim() || undefined,
        address: input.address?.trim() || undefined,
      },
    });
    return created.id;
  }

  async findOne(id: string, tenantId: string) {
    const order = await this.prisma.preCalculatedOrder.findFirst({
      where: { id, tenantId },
      include: {
        items: {
          include: { model: true },
          orderBy: { createdAt: 'asc' },
        },
        postedOrder: { select: { id: true, orderNumber: true, status: true } },
        createdBy: { select: { id: true, name: true } },
      },
    });
    if (!order) throw new NotFoundException('Pre calculated order not found');
    return order;
  }

  async update(id: string, dto: UpdatePreCalculatedOrderDto, tenantId: string) {
    await this.findOne(id, tenantId);
    return this.prisma.preCalculatedOrder.update({
      where: { id },
      data: {
        ...(dto.clientName !== undefined ? { clientName: dto.clientName } : {}),
        ...(dto.salesRep !== undefined ? { salesRep: dto.salesRep } : {}),
        ...(dto.quoteNumber !== undefined ? { quoteNumber: dto.quoteNumber } : {}),
        ...(dto.dueDate !== undefined ? { dueDate: new Date(dto.dueDate) } : {}),
        ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
      },
    });
  }

  async remove(id: string, tenantId: string) {
    const order = await this.findOne(id, tenantId);
    if (order.postedOrderId) {
      throw new BadRequestException('Posted PCO orders cannot be deleted');
    }
    await this.prisma.preCalculatedOrder.delete({ where: { id } });
    return { success: true };
  }

  async addItem(orderId: string, dto: CreatePreCalculatedOrderItemDto, tenantId: string, userId: string) {
    const order = await this.findOne(orderId, tenantId);
    if (order.postedOrderId) {
      throw new BadRequestException('Cannot add items after posting');
    }

    const mergedParams = this.mergeParameters(dto);
    const itemOptions = this.buildOptions(dto);

    const summary = await this.productConfigService.generateConfigurationSummary(
      tenantId,
      dto.modelId,
      mergedParams,
      dto.options ?? {},
    );
    const preview = await this.previewCost(dto, tenantId);
    const estimatedUnitCost = dto.estimatedUnitCost ?? preview.estimatedUnitCost;
    const sellingPrice = dto.sellingPrice ?? preview.sellingPrice;
    const lineCost = estimatedUnitCost * (dto.quantity ?? 1);
    const lineTotal = sellingPrice * (dto.quantity ?? 1);
    const marginPct = lineTotal > 0 ? ((lineTotal - lineCost) / lineTotal) * 100 : 0;

    // Pin the BOM template version id so later edits don't rewrite cost history.
    const templateVersion = await this.prisma.bomTemplate.findFirst({
      where: { tenantId, modelId: dto.modelId, isActive: true, isArchived: false },
      select: { id: true },
    });

    return this.prisma.preCalculatedOrderItem.create({
      data: {
        tenantId,
        preCalculatedOrderId: orderId,
        modelId: dto.modelId,
        quantity: dto.quantity ?? 1,
        parametersJson: mergedParams,
        optionsJson: itemOptions,
        summaryJson: summary.summaryJson,
        estimatedUnitCost,
        sellingPrice,
        lineCost,
        lineTotal,
        marginPct,
        laborUnitCost: preview.quantity > 0 ? (preview.laborCost || 0) / preview.quantity : 0,
        costingJson: preview as any,
        bomTemplateVersionId: templateVersion?.id,
        substitutionsJson: this.buildSubstitutionsSnapshot(dto.substitutions, userId) as any,
      },
      include: { model: true },
    }).then((created) => {
      // Kick off authoritative nesting in the background — see §3.2 / §3.3.
      // Failure is non-fatal: the cached result simply stays null and the UI
      // keeps showing the live estimate.
      this.scheduleNestingRefresh(created.id, dto, tenantId).catch((err) => {
        this.logger.warn(`[addItem] background nesting failed for ${created.id}: ${err?.message || err}`);
      });
      return created;
    });
  }

  async removeItem(orderId: string, itemId: string, tenantId: string) {
    const order = await this.findOne(orderId, tenantId);
    if (order.postedOrderId) {
      throw new BadRequestException('Cannot delete items after posting');
    }
    const item = await this.prisma.preCalculatedOrderItem.findFirst({
      where: { id: itemId, preCalculatedOrderId: orderId, tenantId },
    });
    if (!item) throw new NotFoundException('PCO item not found');
    await this.prisma.preCalculatedOrderItem.delete({ where: { id: itemId } });
    return { success: true };
  }

  async updateItem(orderId: string, itemId: string, dto: { quantity?: number }, tenantId: string) {
    const order = await this.findOne(orderId, tenantId);
    if (order.postedOrderId) {
      throw new BadRequestException('Cannot edit items after posting');
    }
    const item = await this.prisma.preCalculatedOrderItem.findFirst({
      where: { id: itemId, preCalculatedOrderId: orderId, tenantId },
    });
    if (!item) throw new NotFoundException('PCO item not found');
    const data: Record<string, any> = {};
    if (dto.quantity !== undefined && dto.quantity >= 1) {
      data.quantity = dto.quantity;
      const reconstructed = this.reconstructDtoFromItem(item, dto.quantity);
      const preview = await this.previewCost(reconstructed, tenantId);
      const estimatedUnitCost = preview.estimatedUnitCost ?? item.estimatedUnitCost ?? 0;
      const sellingPrice = preview.sellingPrice ?? item.sellingPrice ?? 0;
      const lineCost = preview.lineCost ?? estimatedUnitCost * dto.quantity;
      const lineTotal = preview.lineTotal ?? sellingPrice * dto.quantity;
      data.estimatedUnitCost = estimatedUnitCost;
      data.sellingPrice = sellingPrice;
      data.lineCost = lineCost;
      data.lineTotal = lineTotal;
      data.marginPct = lineTotal > 0 ? ((lineTotal - lineCost) / lineTotal) * 100 : 0;
      data.laborUnitCost = preview.quantity > 0 ? (preview.laborCost || 0) / preview.quantity : item.laborUnitCost;
      data.costingJson = preview as any;
    }
    return this.prisma.preCalculatedOrderItem.update({
      where: { id: itemId },
      data,
      include: { model: true },
    }).then(async (updated) => {
      // Quantity changes invalidate the cached nesting result — clear and refresh.
      if (data.quantity !== undefined) {
        await this.prisma.preCalculatedOrderItem.update({
          where: { id: itemId },
          data: { nestingHash: null, nestingResult: undefined as any, nestingComputedAt: null },
        }).catch(() => undefined);
        // Reconstruct a DTO-like shape from the persisted fields.
        const reconstructed = this.reconstructDtoFromItem(updated, data.quantity);
        this.scheduleNestingRefresh(itemId, reconstructed, tenantId).catch((err) => {
          this.logger.warn(`[updateItem] background nesting failed for ${itemId}: ${err?.message || err}`);
        });
      }
      return updated;
    });
  }

  /**
   * Read-only freshness check used by the UI badge and the polling endpoint.
   * Returns whether the cached nestingResult on a PCO item still matches the
   * inputs that produced it. STALE ⇒ inputs changed since the cache was
   * computed. PENDING ⇒ no cache yet (background pass still queued or in flight).
   */
  async getNestingStatus(orderId: string, itemId: string, tenantId: string) {
    const item = await this.prisma.preCalculatedOrderItem.findFirst({
      where: { id: itemId, preCalculatedOrderId: orderId, tenantId },
    });
    if (!item) throw new NotFoundException('PCO item not found');

    if (!item.nestingHash || !item.nestingResult) {
      return {
        status: 'PENDING' as const,
        hash: null,
        computedAt: null,
        result: null,
        poolStale: false,
      };
    }

    const dto = this.reconstructDtoFromItem(item, item.quantity);
    const expectedHash = this.computeNestingHash(dto);
    const itemFresh = expectedHash === item.nestingHash;

    // Check pool staleness: compare the stored poolSignature on this item's
    // nestingResult (set at pin time) to the current order's signature.
    // If they differ, another item in the order has changed since this item
    // was pinned — the wood-cost share allocation is no longer accurate.
    const order = await this.prisma.preCalculatedOrder.findFirst({
      where: { id: orderId, tenantId },
      include: { items: true },
    });
    const storedPoolSig = (item.nestingResult as any)?.poolSignature;
    const currentPoolSig = order ? this.computePoolSignature(order.items as any[]) : null;
    const wasPooled = (item.nestingResult as any)?.nestingMode === 'CROSS_ITEM_POOLED';
    const poolStale = wasPooled && !!storedPoolSig && !!currentPoolSig && storedPoolSig !== currentPoolSig;

    return {
      status: itemFresh ? ('FRESH' as const) : ('STALE' as const),
      hash: item.nestingHash,
      expectedHash,
      computedAt: item.nestingComputedAt,
      result: item.nestingResult,
      poolStale,
      poolSignature: storedPoolSig || null,
      expectedPoolSignature: currentPoolSig,
    };
  }

  /**
   * Stable hash of the inputs that affect the order-wide pool. When this
   * changes, every pinned item's `nestingResult.poolSignature` becomes stale
   * and the UI should suggest re-pinning.
   */
  private computePoolSignature(items: any[]): string {
    const normalized = items
      .map((it) => ({
        id: it.id,
        modelId: it.modelId,
        quantity: it.quantity,
        params: it.parametersJson || {},
        opts: it.optionsJson || {},
      }))
      .sort((a, b) => a.id.localeCompare(b.id));
    return createHash('sha1').update(stableStringify(normalized)).digest('hex');
  }

  /**
   * Compute a stable sha1 over the inputs that affect nesting. Order matters
   * for nesting (formulas, materials, sheet sizes) but the hash function uses
   * a sorted-key JSON serialization so two semantically equivalent inputs
   * produce the same hash. Anything not in this list won't invalidate the
   * cache (e.g. cosmetic notes, profitPct, salesRep).
   */
  private computeNestingHash(dto: CreatePreCalculatedOrderItemDto): string {
    const canonical = {
      modelId: dto.modelId,
      quantity: dto.quantity ?? 1,
      parameters: dto.parameters ?? {},
      options: dto.options ?? {},
      dimensionOverrides: dto.dimensionOverrides ?? {},
      woodMaterialOverrides: dto.woodMaterialOverrides ?? {},
      edgeBandOverrides: dto.edgeBandOverrides ?? {},
      metalColorOverrides: dto.metalColorOverrides ?? {},
      substitutions: dto.substitutions ?? [],
      sheetWastePolicy: dto.sheetWastePolicy ?? null,
    };
    const json = stableStringify(canonical);
    return createHash('sha1').update(json).digest('hex');
  }

  /**
   * Run dryRun nesting across every item in a PCO (saved or unsaved) and
   * return the per-sheet layouts in the same shape the cutting page renders.
   * This powers the PCO "Preview Nesting" modal (parametric-bom-cost §7.3).
   *
   * For an unsaved preview, pass `dtos`. For a saved PCO, pass `orderId`
   * and we read the items from the DB. Either way the rows from every item
   * are unioned, then `dryRunNesting` groups them by materialId+thickness so
   * panels from multiple cabinets nest onto shared sheets.
   */
  async previewNesting(
    tenantId: string,
    args: { dtos?: CreatePreCalculatedOrderItemDto[]; orderId?: string },
  ) {
    const dtos: CreatePreCalculatedOrderItemDto[] = args.dtos ? [...args.dtos] : [];

    if (args.orderId && !args.dtos) {
      const order = await this.findOne(args.orderId, tenantId);
      for (const item of order.items) {
        dtos.push(this.reconstructDtoFromItem(item, item.quantity));
      }
    }

    if (dtos.length === 0) {
      return {
        layouts: [] as any[],
        materialPools: [] as any[],
        summary: { totalSheets: 0, totalParts: 0, totalCost: 0, avgWastePct: 0 },
      };
    }

    // Build all BOM rows up front, tagging each row with the source item index
    // so the frontend can color-by-cabinet.
    const allRows: any[] = [];
    for (let i = 0; i < dtos.length; i++) {
      const dto = dtos[i];
      const mergedParams = this.mergeParameters(dto);
      const itemOptions = this.buildOptions(dto);
      const quantity = dto.quantity ?? 1;
      const rows = await this.generatePreviewBom(
        tenantId,
        dto.modelId,
        quantity,
        mergedParams,
        itemOptions,
      );
      const itemIndex = i;
      // Carry the configured-item code (or a synthesized one) onto each row so
      // the SheetLayoutViewer can color by configured-item.
      for (const r of rows as any[]) {
        allRows.push({
          ...r,
          configuredItemCode: `Item-${itemIndex + 1}`,
          sourceItemIndex: itemIndex,
          sourceModelId: dto.modelId,
        });
      }
    }

    const sheetData = await this.cuttingService.dryRunNesting(allRows, tenantId);

    // Flatten layouts across all material groups and decorate parts with the
    // sourceItemIndex so the UI can pick a color per configured-item.
    const layouts: any[] = [];
    let totalSheets = 0;
    let totalParts = 0;
    let totalCost = 0;
    let weightedWaste = 0;
    let totalSheetArea = 0;

    for (const sd of sheetData) {
      totalSheets += sd.sheetCount;
      totalCost += sd.totalSheetCost;
      const sheetArea = sd.sheetWidth * sd.sheetHeight;
      const groupArea = sd.sheetCount * sheetArea;
      totalSheetArea += groupArea;
      weightedWaste += sd.wasteArea;
      for (const layout of sd.layouts) {
        totalParts += layout.parts.length;
        // Annotate each placed part with the source item it came from.
        const decoratedParts = layout.parts.map((p: any) => {
          const sourceRow = allRows.find((r) => r.bomPartId && p.partId.startsWith(`dry-${r.bomPartId}-`)) || allRows[0];
          return {
            ...p,
            configuredItemCode: sourceRow?.configuredItemCode,
            color: undefined,
          };
        });
        layouts.push({ ...layout, parts: decoratedParts });
      }
    }

    return {
      layouts,
      materialPools: sheetData.map((sd: any) => ({
        materialId: sd.materialId,
        materialCode: sd.materialCode,
        materialName: sd.materialName,
        thickness: sd.thickness,
        sheetWidthMm: sd.sheetWidth,
        sheetHeightMm: sd.sheetHeight,
        sheetsRequired: sd.sheetCount,
        totalCost: sd.totalSheetCost,
        wastePct: sd.wastePct,
        computedFrom: 'NESTED',
      })),
      summary: {
        totalSheets,
        totalParts,
        totalCost: Number(totalCost.toFixed(2)),
        avgWastePct: totalSheetArea > 0 ? Number(((weightedWaste / totalSheetArea) * 100).toFixed(2)) : 0,
      },
    };
  }

  /**
   * Pin a previously-previewed nesting result onto saved PCO items with
   * **cross-item pooling**. The whole order is nested once, so when adding a
   * second cabinet that fills a previously half-empty sheet, the first
   * cabinet's stored cost drops to its fair share of the now-shared sheet.
   *
   * Algorithm:
   *   1. Gather BOM rows for every item in the order, tagged with sourceItemId.
   *   2. Run dryRunNesting once on the union → sheets per material across all items.
   *   3. For each material, allocate the pool cost back to items by net-area share.
   *   4. Per-item wood cost = (item's area share) × (pool cost). Edge bands,
   *      labor, overhead, accessories stay per-item (not affected by sheet pooling).
   *   5. Store the allocated nestingResult on each item.
   *
   * If `itemId` is given, only that item is updated — useful when the rep
   * wants to lock just one line. The pool calculation still uses every item's
   * BOM rows so the share math reflects the real cross-order usage.
   */
  async pinNesting(orderId: string, tenantId: string, itemId?: string) {
    const order = await this.findOne(orderId, tenantId);
    if (order.items.length === 0) throw new NotFoundException('No items to pin');

    // Build a stable signature for the whole order's pool inputs. Stored on
    // every item's nestingResult so we can detect later when an item's cost
    // is stale relative to the current order (someone added/removed/edited
    // an item that shares its material). Includes only fields that change
    // the pool: every item's id + qty + dimension+material overrides.
    const poolSignature = this.computePoolSignature(order.items as any[]);

    // 1) Build BOM rows for every item, tagged with sourceItemId.
    type TaggedRow = any & { _sourceItemId: string };
    const allRows: TaggedRow[] = [];
    const dtoByItem = new Map<string, CreatePreCalculatedOrderItemDto>();
    for (const item of order.items) {
      const dto = this.reconstructDtoFromItem(item, item.quantity);
      dtoByItem.set(item.id, dto);
      const mergedParams = this.mergeParameters(dto);
      const itemOptions = this.buildOptions(dto);
      const rows = await this.generatePreviewBom(
        tenantId,
        dto.modelId,
        dto.quantity ?? 1,
        mergedParams,
        itemOptions,
      );
      for (const r of rows as any[]) {
        allRows.push({ ...r, _sourceItemId: item.id });
      }
    }

    // 2) Run nesting once on the union.
    const sheetData = await this.cuttingService.dryRunNesting(allRows, tenantId);

    // 3) Build a per-material area + cost map keyed by materialId.
    //    `poolByMaterial` is the authoritative "X sheets purchased, Y total cost"
    //    that the cutting room would actually buy.
    const poolByMaterial = new Map<string, {
      sheets: number;
      totalCost: number;
      totalAreaM2: number;
      sheetWidth: number;
      sheetHeight: number;
      thickness: number;
      materialName: string;
      materialCode: string;
    }>();
    for (const sd of sheetData) {
      const existing = poolByMaterial.get(sd.materialId);
      if (existing) {
        existing.sheets += sd.sheetCount;
        existing.totalCost += sd.totalSheetCost;
        // usedArea is in mm² — convert to m² and accumulate
        existing.totalAreaM2 += sd.usedArea / 1_000_000;
      } else {
        poolByMaterial.set(sd.materialId, {
          sheets: sd.sheetCount,
          totalCost: sd.totalSheetCost,
          totalAreaM2: sd.usedArea / 1_000_000,
          sheetWidth: sd.sheetWidth,
          sheetHeight: sd.sheetHeight,
          thickness: sd.thickness,
          materialName: sd.materialName,
          materialCode: sd.materialCode,
        });
      }
    }

    // 4) Compute each item's net wood-area per material (so we can split
    //    the pool by share). Edge bands and accessories stay per-item.
    const areaByItemAndMaterial = new Map<string, Map<string, number>>(); // itemId → materialId → m²
    for (const r of allRows) {
      if (!r.materialId) continue;
      if (r.isAccessory) continue;
      if (r.partType === 'METAL') continue;
      if (!(r.width > 0 && r.height > 0)) continue;
      const areaM2 = (r.width * r.height * r.quantity) / 1_000_000;
      const itemMap = areaByItemAndMaterial.get(r._sourceItemId) || new Map<string, number>();
      itemMap.set(r.materialId, (itemMap.get(r.materialId) || 0) + areaM2);
      areaByItemAndMaterial.set(r._sourceItemId, itemMap);
    }

    // 5) For each item, compute its share of every material pool, then run
    //    its OWN previewCost (without sheet pooling between items) to get
    //    edge-band, labor, overhead, accessory numbers — and overwrite the
    //    wood cost with the pooled allocation.
    const targets = itemId
      ? order.items.filter((it) => it.id === itemId)
      : order.items;
    if (targets.length === 0) throw new NotFoundException('No matching PCO item');

    const updated: string[] = [];
    for (const item of targets) {
      const dto = dtoByItem.get(item.id)!;
      const baseCost = await this.calculateExactSheetCost(dto, tenantId);

      // Replace the wood materialPools and materialCost with the order-pooled
      // allocation. Iterate every material this item contributes to and
      // compute share = item_area / total_area_for_that_material.
      const itemAreaMap = areaByItemAndMaterial.get(item.id) || new Map();
      let pooledWoodCost = 0;
      const pooledMaterialPools: any[] = [];
      const pooledMaterialIds = new Set<string>();
      for (const [materialId, itemArea] of itemAreaMap.entries()) {
        const pool = poolByMaterial.get(materialId);
        if (!pool || pool.totalAreaM2 <= 0) continue;
        const share = itemArea / pool.totalAreaM2;
        const itemCost = pool.totalCost * share;
        const itemSheets = pool.sheets * share; // fractional, informational
        pooledWoodCost += itemCost;
        pooledMaterialIds.add(materialId);
        pooledMaterialPools.push({
          materialId,
          materialCode: pool.materialCode,
          materialName: pool.materialName,
          thickness: pool.thickness,
          sheetWidthMm: pool.sheetWidth,
          sheetHeightMm: pool.sheetHeight,
          sheetsRequired: Number(itemSheets.toFixed(3)),
          totalCost: Number(itemCost.toFixed(2)),
          shareOfPool: Number((share * 100).toFixed(2)),
          poolSheetsTotal: pool.sheets,
          poolCostTotal: Number(pool.totalCost.toFixed(2)),
          computedFrom: 'NESTED_POOLED',
        });
      }

      // Update materialLines for this item: replace the SHEET_EXACT lines
      // (which are per-item) with the pooled per-material allocation lines,
      // and re-tag them as SHEET_NESTED_POOLED so the breakdown shows the
      // shared-sheet badge.
      const nonWoodLines = (baseCost.materialLines || []).filter((ln: any) => {
        return ln.costMode !== 'SHEET_EXACT' && ln.costMode !== 'SHEET'
          && ln.costMode !== 'SHEET_POOLED' && ln.costMode !== 'M2'
          && !pooledMaterialIds.has(ln.materialId);
      });
      const pooledWoodLines = pooledMaterialPools.map((p) => ({
        materialId: p.materialId,
        materialCode: p.materialCode,
        materialName: p.materialName,
        thickness: p.thickness,
        partName: `All ${p.materialName} parts (pooled across order)`,
        required: p.sheetsRequired,
        unit: 'sheet',
        unitCost: p.poolSheetsTotal > 0 ? p.poolCostTotal / p.poolSheetsTotal : 0,
        lineCost: p.totalCost,
        costMode: 'SHEET_NESTED_POOLED',
        sharePct: p.shareOfPool,
      }));

      // Recompute totals: keep edge / metal / accessory / labor / overhead
      // unchanged from the per-item calc; replace materialCost with pooled.
      const overheadTotal = Number(baseCost.overheadCost || 0);
      const edgeCost = Number(baseCost.edgeCost || 0);
      const metalCost = Number(baseCost.metalCost || 0);
      const accessoryCost = Number(baseCost.accessoryCost || 0);
      const laborCost = Number(baseCost.laborCost || 0);
      const newLineCost = pooledWoodCost + edgeCost + metalCost + accessoryCost + laborCost + overheadTotal;
      const qty = dto.quantity ?? 1;
      const profitPct = Number(baseCost.profitPct || 30);
      const newEstimatedUnitCost = qty > 0 ? newLineCost / qty : newLineCost;
      const newSellingPrice = newEstimatedUnitCost * (1 + profitPct / 100);
      const newLineTotal = newSellingPrice * qty;

      const pooledResult = {
        ...baseCost,
        materialCost: Number(pooledWoodCost.toFixed(2)),
        materialLines: [...pooledWoodLines, ...nonWoodLines],
        materialPools: pooledMaterialPools,
        lineCost: Number(newLineCost.toFixed(2)),
        estimatedUnitCost: Number(newEstimatedUnitCost.toFixed(2)),
        sellingPrice: Number(newSellingPrice.toFixed(2)),
        lineTotal: Number(newLineTotal.toFixed(2)),
        nestingMode: 'CROSS_ITEM_POOLED',
        // Order-wide pool signature at the moment this item was pinned. The
        // `getNestingStatus` endpoint compares this to the current order
        // signature and returns POOL_STALE if they differ — that's the
        // ⚠️ Pool stale badge surfaced on the items list.
        poolSignature,
        breakdown: {
          ...((baseCost as any).breakdown || {}),
          materialTotal: Number(pooledWoodCost.toFixed(2)),
          costTotal: Number(newLineCost.toFixed(2)),
        },
      };

      const hash = this.computeNestingHash(dto);
      await this.prisma.preCalculatedOrderItem.update({
        where: { id: item.id },
        data: {
          nestingHash: hash,
          nestingResult: pooledResult as any,
          nestingComputedAt: new Date(),
          // Also push the pooled numbers up to the persisted summary fields
          // so the saved-items list and the Order Total reflect the real cost.
          estimatedUnitCost: pooledResult.estimatedUnitCost,
          sellingPrice: pooledResult.sellingPrice,
          lineCost: pooledResult.lineCost,
          lineTotal: pooledResult.lineTotal,
        },
      });
      updated.push(item.id);
    }
    return { updatedItemIds: updated };
  }

  /**
   * Run dryRun nesting + persist the result + hash on a single PCO item.
   * Called in the background after addItem / updateItem; failures are logged
   * but never block the user. Idempotent — if the hash already matches the
   * stored hash, we skip the recompute.
   */
  private async scheduleNestingRefresh(
    itemId: string,
    dto: CreatePreCalculatedOrderItemDto,
    tenantId: string,
  ) {
    const hash = this.computeNestingHash(dto);
    const item = await this.prisma.preCalculatedOrderItem.findFirst({ where: { id: itemId, tenantId } });
    if (!item) return;
    if (item.nestingHash === hash && item.nestingResult) return; // already fresh

    // setImmediate-style yielding: do the heavy work after the current macrotask.
    await new Promise((resolve) => setImmediate(resolve));
    const result = await this.calculateExactSheetCost(dto, tenantId);

    await this.prisma.preCalculatedOrderItem.update({
      where: { id: itemId },
      data: {
        nestingHash: hash,
        nestingResult: result as any,
        nestingComputedAt: new Date(),
      },
    });
    this.logger.log(`[nesting] refreshed cache for PCO item ${itemId} (sheets=${(result.materialPools || []).reduce((s: number, p: any) => s + p.sheetsRequired, 0)})`);
  }

  /**
   * Rebuild a CreatePreCalculatedOrderItemDto from a persisted item so we can
   * recompute the nesting hash without re-asking the caller. Quantity comes
   * in as an explicit arg because updateItem may pass the new value before
   * the row is actually written.
   */
  private reconstructDtoFromItem(item: any, quantity: number): CreatePreCalculatedOrderItemDto {
    const opts = (item.optionsJson as Record<string, any>) || {};
    const params = (item.parametersJson as Record<string, any>) || {};
    return {
      modelId: item.modelId,
      quantity,
      parameters: params,
      options: opts,
      dimensionOverrides: undefined,
      woodMaterialOverrides: opts._woodMaterialOverrides,
      edgeBandOverrides: opts._edgeBandOverrides,
      metalColorOverrides: opts._metalColorOverrides,
      substitutions: (item.substitutionsJson as any) || [],
      sheetWastePolicy: undefined,
    } as any;
  }

  /**
   * Pre-flight material availability check — call before posting to surface
   * shortages so sales can swap colours/thicknesses or place a PO first.
   * Non-destructive. Returns { status: 'OK' | 'SHORTAGE', shortages: [...] }.
   */
  async preflightPost(id: string, tenantId: string) {
    const pco = await this.prisma.preCalculatedOrder.findFirst({
      where: { id, tenantId },
      include: { items: { include: { model: true } } },
    });
    if (!pco) throw new NotFoundException('Pre calculated order not found');
    if (!pco.items.length) return { status: 'OK', shortages: [] };

    // Aggregate material demand per materialId from each item's BOM preview.
    const grouped = new Map<string, { materialId: string; required: number; material?: any }>();
    for (const item of pco.items) {
      const mergedParams = { ...(item.parametersJson as any) };
      const itemOptions = { ...(item.optionsJson as any) };
      if (item.substitutionsJson) itemOptions._substitutions = item.substitutionsJson;
      const rows = await this.generatePreviewBom(tenantId, item.modelId, item.quantity, mergedParams, itemOptions);
      for (const row of rows as any[]) {
        if (!row.materialId) continue;
        const qty = row.width && row.height ? (row.width * row.height * row.quantity) / 1000000 : row.quantity;
        const curr = grouped.get(row.materialId) || { materialId: row.materialId, required: 0, material: row.material };
        curr.required += qty;
        grouped.set(row.materialId, curr);
      }
    }

    const shortages: any[] = [];
    for (const [materialId, entry] of grouped.entries()) {
      const levels = await this.prisma.stockLevel.findMany({ where: { tenantId, materialId } });
      const available = levels.reduce((acc, l) => acc + (l.quantityAvailable - l.quantityReserved), 0);
      if (available < entry.required) {
        shortages.push({
          materialId,
          material: entry.material,
          required: entry.required,
          available,
          shortage: entry.required - available,
        });
      }
    }
    return { status: shortages.length ? 'SHORTAGE' : 'OK', shortages };
  }

  async post(id: string, tenantId: string, userId: string) {
    const pco = await this.prisma.preCalculatedOrder.findFirst({
      where: { id, tenantId },
      include: {
        items: {
          include: { model: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!pco) throw new NotFoundException('Pre calculated order not found');
    if (pco.postedOrderId) {
      return this.prisma.productionOrder.findUnique({ where: { id: pco.postedOrderId } });
    }
    if (!pco.items.length) {
      throw new BadRequestException('Add at least one configured item before posting');
    }

    const seqResult = await this.prisma.$queryRaw<any[]>`
      INSERT INTO order_sequences ("id", "tenantId", "nextValue", "createdAt", "updatedAt")
      VALUES (gen_random_uuid(), ${tenantId}, 2, now(), now())
      ON CONFLICT ("tenantId") DO UPDATE 
      SET "nextValue" = order_sequences."nextValue" + 1, "updatedAt" = now()
      RETURNING "nextValue"
    `;
    const nextVal = seqResult[0].nextValue;
    const finalOrderNumber = `ORD-${String(nextVal).padStart(4, '0')}`;

    const order = await this.prisma.productionOrder.create({
      data: {
        tenantId,
        orderNumber: finalOrderNumber,
        clientName: pco.clientName,
        salesRep: pco.salesRep,
        quoteNumber: pco.quoteNumber,
        orderDate: pco.orderDate,
        dueDate: pco.dueDate,
        priority: pco.priority,
        status: 'CONFIRMED',
        notes: [pco.notes, `Created via PCO ${pco.id}`].filter(Boolean).join(' | '),
        createdById: userId,
      },
    });

    for (const item of pco.items) {
      const itemOptions = (item.optionsJson as Record<string, any>) || {};
      const {
        _metalColorOverrides,
        _woodMaterialOverrides,
        _edgeBandOverrides,
        ...cleanOptions
      } = itemOptions;
      const mergedOptions = {
        ...cleanOptions,
        ...(item.substitutionsJson ? { _substitutions: item.substitutionsJson } : {}),
        ...(item.bomTemplateVersionId ? { _bomTemplateVersionId: item.bomTemplateVersionId } : {}),
      };
      const createdCi = await this.productConfigService.createConfiguredItemForOrder({
        tenantId,
        userId,
        orderId: order.id,
        modelId: item.modelId,
        quantity: item.quantity,
        parameters: (item.parametersJson as Record<string, any>) || {},
        options: mergedOptions,
        metalColorOverrides: _metalColorOverrides,
        woodMaterialOverrides: _woodMaterialOverrides,
        edgeBandOverrides: _edgeBandOverrides,
        estimatedUnitCost: item.estimatedUnitCost ?? 0,
        sellingPrice: item.sellingPrice ?? 0,
        lineCost: item.lineCost ?? 0,
        lineTotal: item.lineTotal ?? 0,
        marginPct: item.marginPct ?? 0,
        costingJson: (item.costingJson as Record<string, any>) || undefined,
      });

      // Materialise the BOM → MaterialRequirement rows so inventory / demand
      // reports see the order's needs immediately. Substitutions are already
      // honoured by BomService.generateBOM, so requirements reflect the real
      // materials chosen at sale time.
      if (createdCi?.id) {
        try {
          await this.inventory.calculateMaterialRequirements(createdCi.id, tenantId);
        } catch (err) {
          // Don't block posting on a requirement-calc failure; surface via notes.
          // A missing BOM template, for example, is non-fatal for the order itself.
        }
      }
    }

    await this.prisma.preCalculatedOrder.update({
      where: { id },
      data: {
        status: 'POSTED',
        postedOrderId: order.id,
      },
    });

    // Post-side automation driven by BomRulesSettings.
    const postSettings = await this.bomRules.getOrCreateSettings(tenantId);

    // Fix #3 — optional stock reservation. Off by default so availability
    // shortages don't silently block a sale that's ready to post.
    if (postSettings.autoReserveOnPost) {
      try {
        await this.inventory.reserveMaterialsForOrder(order.id, tenantId);
      } catch (err: any) {
        // Soft-fail: the user can retry reservation from the order page.
        await this.prisma.productionOrder.update({
          where: { id: order.id },
          data: { notes: [order.notes, `Auto-reserve failed: ${err?.message || err}`].filter(Boolean).join(' | ') },
        });
      }
    }

    // Auto-deduction: immediately deduct stock for STOCK_ONLY parts on post.
    // This ensures imported/warehouse items are consumed at sale time.
    if ((postSettings as any).autoDeductStockOnPost) {
      try {
        await this.inventory.deductStockOnlyParts(order.id, tenantId);
      } catch (err: any) {
        await this.prisma.productionOrder.update({
          where: { id: order.id },
          data: { notes: [order.notes, `Auto-deduct failed: ${err?.message || err}`].filter(Boolean).join(' | ') },
        });
      }
    }

    // Fix #4 — auto-draft a SalesInvoice so the financial loop starts on post.
    if (postSettings.autoInvoiceOnPost) {
      try {
        await this.financials.createInvoice(tenantId, userId, {
          orderId: order.id,
          customerName: pco.clientName,
        } as any);
      } catch (err) {
        // Non-fatal: accountants can still create invoice manually.
      }
    }

    // Milestone 2 — materialise cuttable parts and create pending cutting batches
    // so the cutting room can run nesting as soon as the order is posted.
    let cuttingBatchIds: string[] = [];
    let cuttingPartsCount = 0;
    try {
      const pending = await this.cuttingService.createPendingBatches(order.id, tenantId);
      cuttingBatchIds = pending.batchIds;
      cuttingPartsCount = pending.partCount;
    } catch (err: any) {
      // Soft-fail: posting must succeed even if cutting prep fails.
      await this.prisma.productionOrder.update({
        where: { id: order.id },
        data: { notes: [order.notes, `Cutting prep failed: ${err?.message || err}`].filter(Boolean).join(' | ') },
      });
    }

    const postedOrder = await this.prisma.productionOrder.findUnique({
      where: { id: order.id },
      include: { _count: { select: { items: true } } },
    });

    return {
      ...postedOrder,
      cuttingBatchIds,
      cuttingPartsCount,
    };
  }

  private mergeParameters(dto: CreatePreCalculatedOrderItemDto) {
    const merged: Record<string, any> = { ...(dto.parameters ?? {}) };
    const overrides = dto.dimensionOverrides ?? {};
    // Map common alias forms to their canonical counterparts and convert
    // cm → mm. The PCO UI inputs are labeled "Dimensions (cm)" so the user
    // types centimeters, but BOM template formulas are authored in mm
    // (referenceDims are stored in mm, formulas like `W - 2*T` expect mm,
    // and the cost path's `width × height ÷ 1e6` assumes mm²→m²).
    // Thickness (T) stays as-is because it's always authored in mm (e.g. 18).
    const canonicalOf: Record<string, string> = {
      width: 'W', Width: 'W', W: 'W',
      height: 'H', Height: 'H', H: 'H',
      depth: 'D', Depth: 'D', D: 'D',
      thickness: 'T', Thickness: 'T', T: 'T',
    };
    const cmToMmKeys = new Set(['W', 'H', 'D', 'width', 'height', 'depth', 'Width', 'Height', 'Depth']);
    for (const [key, val] of Object.entries(overrides)) {
      const numeric = Number(val);
      const shouldConvert = Number.isFinite(numeric) && cmToMmKeys.has(key);
      const value = shouldConvert ? numeric * 10 : val;
      merged[key] = value;
      const canonical = canonicalOf[key];
      if (canonical && canonical !== key) merged[canonical] = value;
    }
    return merged;
  }

  /**
   * Normalise dimension aliases on the formula evaluation context so templates
   * authored with lowercase variables (`width`, `height`, `depth`, `thickness`)
   * resolve identically to ones authored with the canonical uppercase names
   * (`W`, `H`, `D`, `T`), and vice versa.
   *
   * Rules (preserved from the previous inline implementation):
   *  - If the canonical key (`W`/`H`/`D`/`T`) is present, fill any missing
   *    aliases (`width`/`Width`/...) with the canonical value. Existing alias
   *    values are left untouched, so a UI that sends both `W=800` and
   *    `width=999` will see canonical (`W`) win at formula-evaluation time
   *    while the alias key keeps its passed value.
   *  - If the canonical key is missing, back-fill it from the first alias
   *    that has a value.
   *
   * The (mutated) context is returned for chaining.
   */
  private applyDimensionAliases(context: Record<string, any>): Record<string, any> {
    const aliasMap: Record<string, string[]> = {
      W: ['width', 'Width'],
      H: ['height', 'Height'],
      D: ['depth', 'Depth'],
      T: ['thickness', 'Thickness'],
    };
    for (const [canonical, aliases] of Object.entries(aliasMap)) {
      if (context[canonical] != null) {
        // Canonical present — fill any missing aliases. Don't overwrite an
        // alias that the caller already set.
        for (const alias of aliases) {
          if (context[alias] == null) context[alias] = context[canonical];
        }
      } else {
        // Canonical missing — back-fill from the first alias that has a value.
        for (const alias of aliases) {
          if (context[alias] != null) {
            context[canonical] = context[alias];
            break;
          }
        }
      }
    }
    return context;
  }

  private buildOptions(dto: CreatePreCalculatedOrderItemDto) {
    return {
      ...(dto.options ?? {}),
      ...(dto.metalColorOverrides ? { _metalColorOverrides: dto.metalColorOverrides } : {}),
      ...(dto.woodMaterialOverrides ? { _woodMaterialOverrides: dto.woodMaterialOverrides } : {}),
      ...(dto.edgeBandOverrides ? { _edgeBandOverrides: dto.edgeBandOverrides } : {}),
      ...(dto.notes ? { _salesNotes: dto.notes } : {}),
    };
  }

  private async generatePreviewBom(
    tenantId: string,
    modelId: string,
    quantity: number,
    parameters: Record<string, any>,
    itemOptions: Record<string, any>,
  ) {
    const template = await this.prisma.bomTemplate.findFirst({
      where: { tenantId, modelId, isActive: true },
      include: {
        parts: {
          include: { conditions: true, material: true, edgeBandMaterial: true },
          orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
        },
        accessories: {
          include: { material: true },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
    if (!template) return [];

    const context: Record<string, any> = { ...parameters, ...itemOptions, qty: quantity };
    this.applyDimensionAliases(context);
    const woodMaterialOverrides = (itemOptions._woodMaterialOverrides as Record<string, string>) || {};
    const edgeBandOverrides = (itemOptions._edgeBandOverrides as Record<string, string>) || {};
    const metalColorOverrides = (itemOptions._metalColorOverrides as Record<string, string>) || {};
    const overrideMaterialIds = [
      ...Object.values(woodMaterialOverrides),
      ...Object.values(edgeBandOverrides),
    ].filter(Boolean);
    const overrideMaterials = overrideMaterialIds.length
      ? await this.prisma.material.findMany({ where: { tenantId, id: { in: overrideMaterialIds } } })
      : [];
    const overrideMaterialMap = new Map(overrideMaterials.map((material) => [material.id, material]));

    const parts = template.parts
      .filter((part: any) => this.isPartIncluded(part.conditions || [], context))
      .map((part: any) => {
        let width = Number(evaluateFormula(part.widthFormula, context));
        let height = Number(evaluateFormula(part.heightFormula, context));
        // DEBUG: log when dimensions resolve to 0 (the cause of flat per-piece costs)
        if (width <= 0 || height <= 0) {
          this.logger.warn(`[generatePreviewBom] Part "${part.partName}" got dim 0 — widthFormula="${part.widthFormula}" → ${width}, heightFormula="${part.heightFormula}" → ${height}. Context keys: ${Object.keys(context).join(',')}`);
        }
        const formulaQuantity = Number(evaluateFormula(part.quantityFormula, context));
        const rowQty = this.formulaUsesQty(part.quantityFormula) ? formulaQuantity : formulaQuantity * quantity;
        const isWood = !part.partType || part.partType === 'WOOD';
        const materialOverrideId = isWood && part.materialId ? woodMaterialOverrides[part.materialId] : undefined;
        const edgeBandOverrideId = isWood && part.edgeBandMaterialId ? edgeBandOverrides[part.edgeBandMaterialId] : undefined;
        const gl = part.gapLeft || 0;
        const gr = part.gapRight || 0;
        const gt = part.gapTop || 0;
        const gb = part.gapBottom || 0;

        if (part.constructionNote === 'sides_over_bottom' || part.constructionNote === 'sides_over_top_bottom') {
          if (part.partCategory === 'PANEL' && part.partName.toLowerCase().includes('bottom')) width -= 2 * (part.thickness || 18);
          if (part.constructionNote === 'sides_over_top_bottom' && part.partName.toLowerCase().includes('top')) width -= 2 * (part.thickness || 18);
        }
        if (part.constructionNote === 'top_bottom_over_sides') {
          if (part.partCategory === 'PANEL' && (part.partName.toLowerCase().includes('side') || part.partName.toLowerCase().includes('partition'))) height -= 2 * (part.thickness || 18);
        }
        if (part.partCategory === 'DOOR' || part.partCategory === 'DRAWER_FRONT') {
          width -= (gl + gr);
          height -= (gt + gb);
        }

        const materialId = materialOverrideId || part.materialId;
        const edgeBandMaterialId = edgeBandOverrideId || part.edgeBandMaterialId;
        return {
          bomPartId: part.id,
          partName: part.partName,
          width: Math.max(0, width),
          height: Math.max(0, height),
          depth: part.depthFormula ? Number(evaluateFormula(part.depthFormula, context)) : undefined,
          quantity: rowQty,
          thickness: part.thickness,
          materialId,
          material: materialOverrideId ? overrideMaterialMap.get(materialOverrideId) || part.material : part.material,
          edgeBandMaterialId,
          edgeBandMaterial: edgeBandOverrideId ? overrideMaterialMap.get(edgeBandOverrideId) || part.edgeBandMaterial : part.edgeBandMaterial,
          edgeBandThickness: part.edgeBandThickness,
          edgeBandSides: part.edgeBandSides,
          partCategory: part.partCategory,
          partType: part.partType || 'WOOD',
          sourcingStrategy: part.sourcingStrategy || 'FABRICATE_ONLY',
          grainDirection: part.grainDirection || 'NONE',
          defaultColor: metalColorOverrides[part.id] || part.defaultColor,
          laborMinutesPerUnit: part.laborMinutesPerUnit ?? undefined,
          laborEdgeBandMinutesPerMeter: part.laborEdgeBandMinutesPerMeter ?? undefined,
          laborAssemblyMinutesPerUnit: part.laborAssemblyMinutesPerUnit ?? undefined,
        };
      })
      .filter((row: any) => row.quantity > 0);

    const accessories = template.accessories
      .filter((acc: any) => {
        if (!acc.conditionKey) return true;
        const expected = acc.conditionValue === 'true' ? true : acc.conditionValue === 'false' ? false : acc.conditionValue;
        return context[acc.conditionKey] === expected;
      })
      .map((acc: any) => {
        const formulaQuantity = Number(evaluateFormula(acc.quantityFormula, context));
        return {
          partName: acc.material?.name || 'Accessory',
          materialId: acc.materialId,
          material: acc.material,
          quantity: this.formulaUsesQty(acc.quantityFormula) ? formulaQuantity : formulaQuantity * quantity,
          isAccessory: true,
          width: 0,
          height: 0,
        };
      })
      .filter((row: any) => row.quantity > 0);

    return [...parts, ...accessories];
  }

  private async costBomRows(
    tenantId: string,
    rows: any[],
    opts: {
      wastePct: number;
      overheadCost: number;
      quantity: number;
      profitPct: number;
      sheetWastePolicy?: 'CHARGE_FULL_SHEET' | 'POOL_BY_COLOR_WITHIN_ORDER';
      edgeBandTrimCmPerSide?: number;
    },
  ) {
    const materialIds = [...new Set(rows.map((row) => row.materialId).filter(Boolean))];
    const materials = await this.prisma.material.findMany({
      where: { tenantId, id: { in: materialIds } },
      include: { sheetSizes: { orderBy: [{ priority: 'asc' }, { widthCm: 'asc' }] } },
    });
    const materialMap = new Map(materials.map((material) => [material.id, material]));
    const materialLines: any[] = [];
    const warnings: string[] = [];
    const seenWarnings = new Set<string>();
    const pushWarning = (msg: string) => {
      if (!seenWarnings.has(msg)) {
        seenWarnings.add(msg);
        warnings.push(msg);
      }
    };
    let materialCost = 0;
    let edgeCost = 0;
    let accessoryCost = 0;
    let metalCost = 0;
    let laborTotal = 0;

    // Resolve the tenant's default labor rate once; used if a part has labor minutes but no explicit rate.
    const settings = await this.bomRules.getOrCreateSettings(tenantId);
    const defaultRate = await this.laborRates.getActiveRateByCode(tenantId, settings.defaultLaborRateCode);
    const hourlyRate = defaultRate?.costPerHour ?? 0;

    const rowCostMap = new Map<any, { lineCost: number; costMode: string; required: number; unitCost: number; edgeBandLineCost: number; edgeBandMeters: number }>();

    for (const row of rows) {
      if (!row.materialId) continue;
      const material = materialMap.get(row.materialId) || row.material;
      const unitCost = Number(material?.currentCost || material?.defaultCost || 0);
      let lineCost = 0;
      let required = row.quantity || 0;
      let unit = material?.bomUnit || material?.unit || 'pcs';
      let costMode: 'SHEET' | 'M2' | 'FLAT' | 'METAL' | 'ACCESSORY' = 'FLAT';

      // Warn early on zero-resolution dimensions for sheet-eligible rows.
      if (
        !row.isAccessory &&
        row.partType !== 'METAL' &&
        (Number(row.width) <= 0 || Number(row.height) <= 0)
      ) {
        pushWarning(
          `Part "${row.partName}" formula resolved to 0 — check W/H/D inputs.`,
        );
      }

      if (row.width > 0 && row.height > 0 && row.partType !== 'METAL') {
        const netAreaM2 = (row.width * row.height * row.quantity) / 1000000;
        const areaWithWaste = netAreaM2 * (1 + opts.wastePct / 100);
        const sheet = material?.sheetSizes?.[0];
        const sheetWidthMm = sheet?.widthCm ? sheet.widthCm * 10 : material?.defaultSheetWidth;
        const sheetHeightMm = sheet?.heightCm ? sheet.heightCm * 10 : material?.defaultSheetHeight;
        const sheetAreaM2 = sheetWidthMm && sheetHeightMm ? (sheetWidthMm * sheetHeightMm) / 1000000 : 0;
        const costPerSheet = Number(sheet?.costPerSheet || unitCost || 0);
        if (sheetAreaM2 > 0 && costPerSheet > 0) {
          required = Math.ceil(areaWithWaste / sheetAreaM2);
          unit = 'sheet';
          lineCost = required * costPerSheet;
          costMode = 'SHEET';
        } else {
          required = areaWithWaste * Number(material?.bomToStock || 1);
          unit = material?.stockUnit || 'm2';
          lineCost = required * unitCost;
          // No sheet info on a sheet-eligible row → still bill via area (M2)
          // when we have a unit cost, otherwise fall back to flat per-piece.
          costMode = unitCost > 0 ? 'M2' : 'FLAT';
          if (unitCost > 0) {
            pushWarning(
              `Material "${material?.code || material?.name || row.materialId}" has no sheet size — used flat unit cost.`,
            );
          }
        }
        materialCost += lineCost;
      } else {
        required = row.quantity * Number(material?.bomToStock || 1);
        lineCost = required * unitCost;
        if (row.partType === 'METAL') {
          metalCost += lineCost;
          costMode = 'METAL';
        } else if (row.isAccessory) {
          accessoryCost += lineCost;
          costMode = 'ACCESSORY';
        } else {
          materialCost += lineCost;
          costMode = 'FLAT';
        }
      }

      // Material has no cost at all — no sheet cost path and no per-unit cost — line is effectively zero.
      const sheet = material?.sheetSizes?.[0];
      const hasSheetCost = Number(sheet?.costPerSheet || 0) > 0;
      if (!unitCost && !hasSheetCost) {
        pushWarning(
          `Material "${material?.code || material?.name || row.materialId}" has no cost set — line was estimated as 0.`,
        );
      }

      rowCostMap.set(row, { lineCost, costMode, required, unitCost, edgeBandLineCost: 0, edgeBandMeters: 0 });

      materialLines.push({
        materialId: row.materialId,
        materialCode: material?.code,
        materialName: material?.name || row.partName,
        partName: row.partName,
        partCategory: row.partCategory,
        thickness: row.thickness ?? material?.thickness ?? null,
        required,
        unit,
        unitCost,
        lineCost,
        costMode,
      });

      if (row.edgeBandMaterialId && row.edgeBandMaterial && row.width > 0 && row.height > 0) {
        const ebMaterial = materialMap.get(row.edgeBandMaterialId) || row.edgeBandMaterial;
        const ebUnitCost = Number(ebMaterial?.currentCost || ebMaterial?.defaultCost || 0);
        // Edge-band linear meters now include trim waste (default 6 cm per
        // edged side) — see parametric-bom-cost spec §6.3.
        const linearMeters = this.edgeBandMetersWithTrim(row, opts.edgeBandTrimCmPerSide ?? 6);
        const ebLineCost = linearMeters * ebUnitCost * Number(ebMaterial?.bomToStock || 1);
        edgeCost += ebLineCost;
        const rowCost = rowCostMap.get(row);
        if (rowCost) {
          rowCost.edgeBandLineCost = ebLineCost;
          rowCost.edgeBandMeters = linearMeters;
        }
        materialLines.push({
          materialId: row.edgeBandMaterialId,
          materialCode: ebMaterial?.code,
          materialName: ebMaterial?.name,
          partName: `${row.partName} edge band`,
          required: linearMeters,
          unit: ebMaterial?.bomUnit || ebMaterial?.unit || 'm',
          unitCost: ebUnitCost,
          lineCost: ebLineCost,
          costMode: 'M2',
        });
      }

      // ── Labor (per-row) ─ uses tenant default hourly rate ──
      if (hourlyRate > 0 && !row.isAccessory) {
        const minPerUnit = Number(row.laborMinutesPerUnit || 0);
        const minEbPerMeter = Number(row.laborEdgeBandMinutesPerMeter || 0);
        const minAssembly = Number(row.laborAssemblyMinutesPerUnit || 0);
        // Edge-band labor is paid per meter of band run through the machine,
        // including trim — match the cost path so labor and material agree.
        const ebMetersWithTrim = row.width > 0 && row.height > 0
          ? this.edgeBandMetersWithTrim(row, opts.edgeBandTrimCmPerSide ?? 6) / Math.max(1, Number(row.quantity || 1))
          : 0;
        const minutesPerUnit = minPerUnit + ebMetersWithTrim * minEbPerMeter + minAssembly;
        if (minutesPerUnit > 0) {
          laborTotal += (minutesPerUnit / 60) * hourlyRate * Number(row.quantity || 0);
        }
      }
    }

    const overheadTotal = opts.overheadCost * opts.quantity;

    // ── Sheet pooling (parametric-bom-cost spec §6.1.a) ─────────────────────
    // When the tenant policy is POOL_BY_COLOR_WITHIN_ORDER, replace per-row
    // sheet rounding with a single pool per material. Total area + waste is
    // divided by sheet area once; the resulting cost is allocated back to the
    // contributing material lines in proportion to their net-area share, so
    // the leftover half-sheet is split across all lines using that color
    // rather than dumped on whichever cabinet rounded up first.
    let materialPools: any[] = [];
    if (opts.sheetWastePolicy === 'POOL_BY_COLOR_WITHIN_ORDER') {
      const pooled = this.poolSheetsByMaterial(rows, materialLines, materialMap, opts);
      materialCost = pooled.materialCost;
      materialPools = pooled.materialPools;
    }

    const lineCost = materialCost + edgeCost + accessoryCost + metalCost + laborTotal + overheadTotal;
    const estimatedUnitCost = opts.quantity > 0 ? lineCost / opts.quantity : lineCost;
    const sellingPrice = estimatedUnitCost * (1 + opts.profitPct / 100);
    const lineTotal = sellingPrice * opts.quantity;
    const marginPct = lineTotal > 0 ? ((lineTotal - lineCost) / lineTotal) * 100 : 0;

    // Attach per-row cost metadata so callers (e.g. live BOM preview) can show
    // a line cost for each part without re-implementing the cost rules.
    for (const row of rows) {
      const rc = rowCostMap.get(row);
      if (!rc) continue;
      row.lineCost = rc.lineCost;
      row.costMode = rc.costMode;
      row.required = rc.required;
      row.unitCost = rc.unitCost;
      row.edgeBandLineCost = rc.edgeBandLineCost;
      row.edgeBandMeters = rc.edgeBandMeters;
      row.totalLineCost = rc.lineCost + rc.edgeBandLineCost;
    }

    return {
      materialCost,
      edgeCost,
      accessoryCost,
      metalCost,
      laborCost: laborTotal,
      overheadCost: overheadTotal,
      estimatedUnitCost,
      sellingPrice,
      lineCost,
      lineTotal,
      profitPct: opts.profitPct,
      marginPct,
      wastePct: opts.wastePct,
      materialLines,
      materialPools,
      sheetWastePolicy: opts.sheetWastePolicy ?? 'POOL_BY_COLOR_WITHIN_ORDER',
      warnings,
      // Structured breakdown (new) — material / labor / overhead / margin buckets
      breakdown: {
        materialTotal: materialCost,
        edgeTotal: edgeCost,
        accessoryTotal: accessoryCost,
        metalTotal: metalCost,
        laborTotal,
        overheadTotal,
        costTotal: lineCost,
        marginAmount: lineTotal - lineCost,
        sellingTotal: lineTotal,
      },
    };
  }

  /**
   * POOL_BY_COLOR_WITHIN_ORDER allocator (parametric-bom-cost spec §6.1.a).
   *
   * Re-distributes panel-line costs across rows that share the same material
   * so the leftover half-sheet is split by net-area share rather than dumped
   * on whichever row rounded up first. Returns the new total `materialCost`
   * for the panels plus a `materialPools[]` summary the UI can render.
   *
   * Inputs:
   *   - `rows`            — the BOM rows (used to recompute net area).
   *   - `materialLines`   — mutated in place; panel lines for pooled
   *                         materials get `lineCost` rewritten and
   *                         `costMode` flipped to `SHEET_POOLED`.
   *   - `materialMap`     — Material lookup with sheetSizes.
   *   - `opts.wastePct`   — applied before ceil-to-sheet.
   *
   * Non-poolable lines (no sheet info, zero cost-per-sheet, no panel rows)
   * fall back to whatever cost the per-row loop already wrote.
   */
  private poolSheetsByMaterial(
    rows: any[],
    materialLines: any[],
    materialMap: Map<string, any>,
    opts: { wastePct: number },
  ): { materialCost: number; materialPools: any[] } {
    // Group panel rows by materialId.
    const groups = new Map<string, { rows: any[]; totalNetAreaM2: number }>();
    for (const row of rows) {
      if (!row.materialId) continue;
      if (row.isAccessory) continue;
      if (row.partType === 'METAL') continue;
      if (!(row.width > 0 && row.height > 0)) continue;
      const netAreaM2 = (row.width * row.height * row.quantity) / 1_000_000;
      const bucket = groups.get(row.materialId) || { rows: [], totalNetAreaM2: 0 };
      bucket.rows.push({ ...row, netAreaM2 });
      bucket.totalNetAreaM2 += netAreaM2;
      groups.set(row.materialId, bucket);
    }

    let materialCost = 0;
    const materialPools: any[] = [];

    // Re-add accessory/metal/edge lines that the per-row loop already costed
    // — those don't pool. We do that by walking materialLines later.
    const pooledMaterialIds = new Set<string>();

    for (const [materialId, bucket] of groups.entries()) {
      const material = materialMap.get(materialId);
      if (!material) continue;
      const sheet = material.sheetSizes?.[0];
      const sheetWidthMm = sheet?.widthCm ? sheet.widthCm * 10 : material.defaultSheetWidth;
      const sheetHeightMm = sheet?.heightCm ? sheet.heightCm * 10 : material.defaultSheetHeight;
      const sheetAreaM2 =
        sheetWidthMm && sheetHeightMm ? (sheetWidthMm * sheetHeightMm) / 1_000_000 : 0;
      const unitCost = Number(material.currentCost || material.defaultCost || 0);
      const costPerSheet = Number(sheet?.costPerSheet || unitCost || 0);

      // If the material has no sheet info or no cost, the per-row loop's cost
      // already lives in materialLines under `costMode: 'M2'` or `'FLAT'`.
      // Pooling only applies when sheet area + cost-per-sheet are both set.
      if (sheetAreaM2 <= 0 || costPerSheet <= 0) {
        // Add the existing line cost back unchanged.
        for (const ln of materialLines) {
          if (ln.materialId === materialId && (ln.costMode === 'M2' || ln.costMode === 'FLAT')) {
            materialCost += Number(ln.lineCost || 0);
          }
        }
        continue;
      }

      const totalAreaWithWaste = bucket.totalNetAreaM2 * (1 + (opts.wastePct || 0) / 100);
      const sheetsRequired = Math.ceil(totalAreaWithWaste / sheetAreaM2);
      const poolCost = sheetsRequired * costPerSheet;
      pooledMaterialIds.add(materialId);

      // Rewrite each contributing material line for this material with its
      // proportional share of the pool cost. We only touch lines whose
      // costMode is SHEET (i.e. ones the per-row loop priced via sheets).
      const denom = bucket.totalNetAreaM2 || 1;
      for (const ln of materialLines) {
        if (ln.materialId !== materialId) continue;
        if (ln.costMode !== 'SHEET') continue;
        const sourceRow = bucket.rows.find(
          (r) => r.partName === ln.partName,
        );
        const rowAreaM2 = sourceRow?.netAreaM2 ?? 0;
        const share = rowAreaM2 / denom;
        ln.lineCost = poolCost * share;
        ln.costMode = 'SHEET_POOLED';
        ln.poolId = materialId;
        ln.sheetsRequiredPooled = sheetsRequired;
      }

      materialCost += poolCost;

      materialPools.push({
        materialId,
        materialCode: material.code,
        materialName: material.name,
        totalAreaM2: Number(bucket.totalNetAreaM2.toFixed(4)),
        sheetsRequired,
        sheetWidthMm,
        sheetHeightMm,
        sheetAreaM2: Number(sheetAreaM2.toFixed(4)),
        costPerSheet,
        totalCost: Number(poolCost.toFixed(2)),
        computedFrom: 'ESTIMATE',
      });
    }

    // Materials that didn't qualify for pooling (e.g. no panels matched, or
    // they were already costed as M2/FLAT) keep their original line costs —
    // re-sum any non-pooled non-edge lines so the total is right.
    for (const ln of materialLines) {
      if (!ln.materialId) continue;
      if (pooledMaterialIds.has(ln.materialId)) continue;
      // skip edge-band lines (their cost is in edgeCost) — they have a
      // partName ending in "edge band".
      if (typeof ln.partName === 'string' && ln.partName.endsWith('edge band')) continue;
      if (ln.costMode === 'M2' || ln.costMode === 'FLAT') {
        materialCost += Number(ln.lineCost || 0);
      }
    }

    return { materialCost, materialPools };
  }

  private edgeBandMeters(row: any) {
    const sides = row.edgeBandSides || '';
    let linearMM = 0;
    if (sides === 'ALL' || sides === 'LW') linearMM += 2 * row.width + 2 * row.height;
    else {
      if (sides.includes('L')) linearMM += 2 * row.width;
      if (sides.includes('W')) linearMM += 2 * row.height;
      if (sides === 'L1') linearMM += row.width;
      if (sides === 'L1W') linearMM += row.width + 2 * row.height;
      if (sides === 'W1') linearMM += row.height;
      if (sides === 'L2') linearMM += 2 * row.width;
      if (sides === 'W2') linearMM += 2 * row.height;
    }
    return linearMM / 1000;
  }

  /**
   * Count the number of physical sides edged on a row, used for trim-waste
   * accounting in the edge-band cost path. Mirrors the cases enumerated in
   * `edgeBandMeters`. (parametric-bom-cost spec §6.3)
   *   - ALL / LW / L2W2  → 4
   *   - L1W / W1L (etc)  → 3
   *   - L / W / L2 / W2  → 2
   *   - L1 / W1          → 1
   */
  private countEdgedSides(row: any): number {
    const sides = (row.edgeBandSides || '').toUpperCase();
    if (!sides) return 0;
    if (sides === 'ALL' || sides === 'LW' || sides === 'L2W2') return 4;
    if (sides === 'L1W') return 3;
    if (sides === 'L' || sides === 'W' || sides === 'L2' || sides === 'W2') return 2;
    if (sides === 'L1' || sides === 'W1') return 1;
    return 0;
  }

  /**
   * Edge-band linear meters per part *with* trim waste applied. Trim is added
   * once per edged side (default 6 cm = 3 cm start + 3 cm end), then scaled
   * by row.quantity so a 50×50 cm part on 4 sides at qty 1 returns 2.24 m.
   * The tenant trim setting is read by previewCost and threaded down through
   * `opts.edgeBandTrimCmPerSide`.
   */
  private edgeBandMetersWithTrim(row: any, trimCmPerSide: number): number {
    const net = this.edgeBandMeters(row);
    if (net <= 0) return 0;
    const trimMeters = (trimCmPerSide || 0) / 100;
    const sides = this.countEdgedSides(row);
    return (net + sides * trimMeters) * row.quantity;
  }

  private isPartIncluded(conditions: Array<{ conditionJson: any; action: string }>, context: Record<string, any>) {
    if (!conditions.length) return true;
    let included = true;
    for (const condition of conditions) {
      const matches = Object.entries(condition.conditionJson || {}).every(([key, expected]) => context[key] === expected);
      if (!matches) continue;
      included = condition.action === 'INCLUDE';
    }
    return included;
  }

  private formulaUsesQty(formula: string) {
    return /\bqty\b/i.test(formula || '');
  }

  // ─── BOM-rules helpers ────────────────────────────────────

  private unresolvedBlockers(
    fitChecks: FitCheckResult[],
    substitutions: SubstitutionChoiceDto[],
  ): FitCheckResult[] {
    const subSet = new Set(
      substitutions.filter((s) => s.reason === 'SHEET_FIT' || s.reason === 'THICKNESS').map((s) => s.bomPartId),
    );
    return fitChecks.filter((r) => !r.fits && !subSet.has(r.bomPartId));
  }

  /**
   * Swap each row's material / thickness when a substitution was chosen.
   * - SHEET_FIT: keeps the row; annotates the chosen sheet-size id so the UI
   *   can show it and costing uses that sheet's cost when available.
   * - THICKNESS: replaces the row with N rows, one per chosen layer, keeping
   *   width/height/quantity so the cutting optimizer yields N sheets per panel.
   */
  private async applySubstitutions(
    rows: any[],
    substitutions: SubstitutionChoiceDto[],
    tenantId: string,
  ) {
    if (!substitutions.length) return rows;
    const subMap = new Map<string, SubstitutionChoiceDto>();
    for (const s of substitutions) if (s.bomPartId) subMap.set(s.bomPartId, s);

    // Collect all materials referenced by chosen layers so we can enrich rows.
    const layerMaterialIds = Array.from(
      new Set(
        substitutions
          .filter((s) => s.reason === 'THICKNESS' && Array.isArray(s.chosenLayers))
          .flatMap((s) => s.chosenLayers!.map((l) => l.materialId)),
      ),
    );
    const layerMaterials = layerMaterialIds.length
      ? await this.prisma.material.findMany({ where: { tenantId, id: { in: layerMaterialIds } } })
      : [];
    const materialMap = new Map(layerMaterials.map((m) => [m.id, m]));

    const out: any[] = [];
    for (const row of rows) {
      const sub = row.bomPartId ? subMap.get(row.bomPartId) : undefined;
      if (!sub) {
        out.push(row);
        continue;
      }
      if (sub.reason === 'SHEET_FIT') {
        out.push({
          ...row,
          _substitutedSheetSizeId: sub.chosenSheetSizeId,
          _substitutionReason: 'SHEET_FIT',
        });
      } else if (sub.reason === 'THICKNESS' && sub.chosenLayers?.length) {
        for (const layer of sub.chosenLayers) {
          const mat = materialMap.get(layer.materialId);
          out.push({
            ...row,
            materialId: layer.materialId,
            material: mat || row.material,
            thickness: layer.thickness,
            _substitutionReason: 'THICKNESS',
            _layerOf: row.bomPartId,
          });
        }
      } else {
        out.push(row);
      }
    }
    return out;
  }

  /**
   * Canonicalize substitution choices and stamp them server-side with userId + timestamp.
   * Returns null when there are no substitutions so Prisma gets a NULL column.
   */
  private buildSubstitutionsSnapshot(
    substitutions: SubstitutionChoiceDto[] | undefined,
    userId: string,
  ) {
    if (!substitutions?.length) return null;
    const now = new Date().toISOString();
    return substitutions.map((s) => ({
      bomPartId: s.bomPartId,
      reason: s.reason,
      chosenSheetSizeId: s.chosenSheetSizeId,
      chosenLayers: s.chosenLayers,
      deltaMm: s.deltaMm,
      totalCostPerSquareMeter: s.totalCostPerSquareMeter,
      costPerSheet: s.costPerSheet,
      chosenByUserId: userId,
      chosenAt: now,
    }));
  }
}
