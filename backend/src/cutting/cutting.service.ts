import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { BomService } from '../bom/bom.service';
import { CncPostProcessorRegistry } from './post-processors/post-processor.registry';
import type { CncExportOptions, CncExportResult, CncFormatMeta, CncSheetJob } from './post-processors/types';

type LayoutRow = {
  partId: string;
  x: number;
  y: number;
  rotated: boolean;
  width: number;
  height: number;
};

type NestPart = {
  id: string;
  width: number;
  height: number;
  grainDirection?: string;
};

type EdgeBandInfo = {
  sides: string;
  thickness: number;
};

function parseEdgeBand(labelJson: any): EdgeBandInfo {
  const eb = typeof labelJson?.edgeBand === 'string' ? labelJson.edgeBand : '';
  const match = eb.match(/^([A-Z0-9]+)\s+(\d+(?:\.\d+)?)\s*mm$/i);
  if (match) {
    return { sides: match[1], thickness: parseFloat(match[2]) };
  }
  return { sides: '', thickness: 0 };
}

// Standard sheet sizes to try (width × height) — PORTRAIT orientation.
// Height is always the longer dimension; grain runs along height (Y axis).
const STANDARD_SHEETS: Array<{ width: number; height: number }> = [
  { width: 2100, height: 2800 },
  { width: 1830, height: 3660 },
];

// Beam saw parameters (SCM Gabbiani S)
const KERF_WIDTH = 4.4;  // mm — blade thickness
const TRIM_SIZE = 10;    // mm — edge trim per side

@Injectable()
export class CuttingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bomService: BomService,
    private readonly postProcessors: CncPostProcessorRegistry = new CncPostProcessorRegistry(),
  ) {}

  async generateCuttingParts(orderId: string, tenantId: string) {
    const order = await this.prisma.productionOrder.findFirst({
      where: { id: orderId, tenantId },
    });
    if (!order) throw new NotFoundException('Order not found');

    const configuredItems = await this.prisma.configuredItem.findMany({
      where: { tenantId, orderId },
      include: { model: true },
    });

    // Release sheet reservations from prior batches before wiping them.
    const priorBatches = await this.prisma.cuttingBatch.findMany({
      where: { tenantId, orderId },
      select: { materialId: true, sheetWidth: true, sheetHeight: true },
    });
    for (const pb of priorBatches) {
      try {
        const widthCm = Math.round((pb.sheetWidth || 0) / 10);
        const heightCm = Math.round((pb.sheetHeight || 0) / 10);
        if (widthCm > 0 && heightCm > 0) {
          const sheet = await this.prisma.materialSheetSize.findFirst({
            where: { tenantId, materialId: pb.materialId, widthCm, heightCm },
          });
          if (sheet && sheet.reservedQty > 0) {
            await this.prisma.materialSheetSize.update({
              where: { id: sheet.id },
              data: { reservedQty: { decrement: 1 } },
            });
          }
        }
      } catch {
        /* non-fatal */
      }
    }

    await this.prisma.cuttingLayout.deleteMany({
      where: { batch: { orderId, tenantId } },
    });
    await this.prisma.cuttingBatch.deleteMany({
      where: { tenantId, orderId },
    });
    await this.prisma.cuttingPart.deleteMany({
      where: { tenantId, orderId },
    });

    const createdParts = [];
    for (const configuredItem of configuredItems) {
      const bomRows = await this.bomService.generateBOM(configuredItem.id, tenantId);
      const ciOptions = (configuredItem.optionsJson as Record<string, any>) || {};
      const substitutionsArr: any[] = Array.isArray(ciOptions._substitutions) ? ciOptions._substitutions : [];
      const subByPart = new Map<string, any>();
      for (const s of substitutionsArr) if (s?.bomPartId) subByPart.set(s.bomPartId, s);

      for (const row of bomRows) {
        const r = row as any;
        if (!r.materialId || r.width <= 0 || r.height <= 0 || r.quantity <= 0) continue;
        if (r.isAccessory) continue; // accessories are not cut parts

        // BOM service already expands THICKNESS substitutions (one row per chosen layer)
        // and tags SHEET_FIT rows with chosenSheetSizeId. So treat each row as-is.
        // Keep the re-entrancy guard: if a row still has an un-expanded substitution
        // (e.g. historical data), expand here for safety.
        const sub = r.bomPartId && !r.substitutionReason ? subByPart.get(r.bomPartId) : undefined;
        let expanded: Array<typeof r> = [r];
        if (sub?.reason === 'THICKNESS' && Array.isArray(sub.chosenLayers) && sub.chosenLayers.length) {
          expanded = sub.chosenLayers.map((layer: any) => ({
            ...r,
            materialId: layer.materialId,
            thickness: layer.thickness,
            substitutionReason: 'THICKNESS',
            layerOfBomPartId: r.bomPartId,
          }));
        }

        for (const rr of expanded) {

        // Use BOM part grain direction, falling back to material level
        const mat = await this.prisma.material.findFirst({ where: { id: rr.materialId } });
        const grain = (rr.grainDirection && rr.grainDirection !== 'NONE') ? rr.grainDirection : (mat?.grainDirection || 'NONE');

        // Apply edge banding deductions to cutting dimensions
        let cutWidth = rr.width;
        let cutHeight = rr.height;
        const ebThick = rr.edgeBandThickness || 0;
        const ebSides = rr.edgeBandSides || '';
        if (ebThick > 0 && ebSides) {
          // Deduct edge banding from finished size to get net cutting size
          if (ebSides === 'ALL' || ebSides === 'LW') {
            cutWidth -= 2 * ebThick;
            cutHeight -= 2 * ebThick;
          } else {
            if (ebSides.includes('L')) cutWidth -= 2 * ebThick;
            if (ebSides === 'L1' || ebSides === 'L1W') cutWidth -= ebThick;
            if (ebSides.includes('W')) cutHeight -= 2 * ebThick;
            if (ebSides === 'W1') cutHeight -= ebThick;
          }
          cutWidth = Math.max(1, cutWidth);
          cutHeight = Math.max(1, cutHeight);
        }

        const part = await this.prisma.cuttingPart.create({
          data: {
            tenantId,
            orderId,
            configuredItemId: configuredItem.id,
            materialId: rr.materialId,
            partName: rr.partName,
            width: cutWidth,
            height: cutHeight,
            quantity: rr.quantity,
            thickness: rr.thickness ?? undefined,
            grainDirection: grain,
            partType: rr.partType || 'WOOD',
            sourcingStrategy: rr.sourcingStrategy || 'FABRICATE_ONLY',
            defaultColor: rr.defaultColor,
            fabricationNotes: rr.fabricationNotes,
            sheetRuleMaxWidth: rr.sheetRuleMaxWidth,
            sheetRuleGroupBelow: rr.sheetRuleGroupBelow,
            sheetRuleGroupAbove: rr.sheetRuleGroupAbove,
            labelJson: {
              orderNumber: order.orderNumber,
              configuredItemCode: configuredItem.generatedCode,
              modelName: configuredItem.model.name,
              partName: rr.partName,
              width: cutWidth,
              height: cutHeight,
              finishedWidth: rr.width,
              finishedHeight: rr.height,
              edgeBand: ebSides ? `${ebSides} ${ebThick}mm` : undefined,
              grain,
              partCategory: rr.partCategory,
              partType: rr.partType || 'WOOD',
              color: rr.defaultColor,
              sourcingStrategy: rr.sourcingStrategy,
              substitutionReason: rr.substitutionReason,
              layerOfBomPartId: rr.layerOfBomPartId,
              chosenSheetSizeId: sub?.reason === 'SHEET_FIT' ? sub.chosenSheetSizeId : undefined,
            },
          },
        });
        createdParts.push(part);
        }
      }
    }

    return createdParts;
  }

  /**
   * Prepares cutting parts and pending batches after a PCO is posted.
   * Does NOT run nesting — it simply materialises the cuttable parts and
   * creates one pending batch per material so the cutting room can open the
   * order and run optimization immediately.
   */
  async createPendingBatches(orderId: string, tenantId: string) {
    const parts = await this.generateCuttingParts(orderId, tenantId);
    if (parts.length === 0) return { batchIds: [], partCount: 0 };

    const groups = new Map<string, { materialId: string; count: number }>();
    for (const part of parts) {
      const existing = groups.get(part.materialId);
      if (existing) {
        existing.count += part.quantity || 1;
      } else {
        groups.set(part.materialId, { materialId: part.materialId, count: part.quantity || 1 });
      }
    }

    const batchIds: string[] = [];
    for (const group of groups.values()) {
      const batch = await this.prisma.cuttingBatch.create({
        data: {
          tenantId,
          orderId,
          materialId: group.materialId,
          sheetWidth: 0,
          sheetHeight: 0,
          status: 'pending',
          metricsJson: {
            runMode: 'PENDING_FROM_PCO',
            partCount: group.count,
          },
        },
      });
      batchIds.push(batch.id);
    }

    return { batchIds, partCount: parts.length };
  }

  /**
   * Optimizes cutting for an order.
   * Groups parts by materialId + thickness so that different thicknesses
   * of the same material go on separate sheets.
   * Tries all standard sheet sizes and picks the one with the least waste.
   * Respects the selected machine's kerf, trim and maximum cut length.
   */
  async optimizeOrder(orderId: string, tenantId: string, machineId?: string) {
    const parts = await this.generateCuttingParts(orderId, tenantId);
    const { kerf, trim, maxCutLength } = await this.resolveMachineProfile(tenantId, machineId);
    const runKey = randomUUID();
    const materialIds = [...new Set(parts.map((p) => p.materialId))];
    const materials = await this.prisma.material.findMany({
      where: { tenantId, id: { in: materialIds } },
    });

    // Build a map for quick lookup
    const materialMap = new Map<string, any>();
    for (const m of materials) {
      materialMap.set(m.id, m);
    }

    // ── Group by materialId + thickness ──────────────────────────────────────
    const partsByGroup = new Map<string, typeof parts>();
    for (const part of parts) {
      const thickness = part.thickness ?? materialMap.get(part.materialId)?.thickness ?? 0;
      const groupKey = `${part.materialId}__${thickness}`;
      const bucket = partsByGroup.get(groupKey) || [];
      // Expand quantity into individual pieces for nesting
      for (let i = 0; i < part.quantity; i += 1) {
        bucket.push({ ...part, quantity: 1 });
      }
      partsByGroup.set(groupKey, bucket);
    }

    const result = [];

    for (const [groupKey, flatParts] of partsByGroup.entries()) {
      const [materialId] = groupKey.split('__');
      const material = materialMap.get(materialId);
      const grain = material?.grainDirection || 'NONE';

      // Determine best sheet size: try all standard sizes + material default
      let candidateSheets = [...STANDARD_SHEETS];
      if (material?.defaultSheetWidth && material?.defaultSheetHeight) {
        const rawW = material.defaultSheetWidth;
        const rawH = material.defaultSheetHeight;
        const matSheet = { width: Math.min(rawW, rawH), height: Math.max(rawW, rawH) };
        // Add material-specific sheet only if not already in the list
        if (!candidateSheets.some(s => s.width === matSheet.width && s.height === matSheet.height)) {
          candidateSheets.push(matSheet);
        }
      }

      // Respect machine physical limits (max cut length applies to the sheet's long side)
      if (maxCutLength > 0) {
        candidateSheets = candidateSheets.filter(s => s.height <= maxCutLength);
        if (candidateSheets.length === 0) {
          candidateSheets = [{ width: Math.min(maxCutLength, 2100), height: maxCutLength }];
        }
      }

      // Find the largest part to ensure we pick a sheet that can fit it
      const maxPartW = Math.max(...flatParts.map(p => Math.min(p.width, p.height)));
      const maxPartH = Math.max(...flatParts.map(p => Math.max(p.width, p.height)));

      // Filter to sheets that can fit the largest part
      let viableSheets = candidateSheets.filter(
        s => (s.width >= maxPartW && s.height >= maxPartH) || (s.width >= maxPartH && s.height >= maxPartW)
      );

      // If no viable standard sheet, fall back to material default or largest standard
      const sheetsToTry = viableSheets.length > 0
        ? viableSheets
        : [candidateSheets[candidateSheets.length - 1]];

      // Run nesting for each candidate sheet size, pick the one with least total waste
      let bestLayouts: Array<{ usedArea: number; parts: LayoutRow[] }> | null = null;
      let bestSheet = sheetsToTry[0];
      let bestWaste = Infinity;
      let bestUnplaced = 0;

      for (const sheet of sheetsToTry) {
        const nestParts: NestPart[] = flatParts.map((p) => ({
          id: p.id, width: p.width, height: p.height,
          grainDirection: (p as any).grainDirection || grain,
        }));
        const { sheets: layouts, unplaced } = this.runGuillotineNesting(nestParts, sheet.width, sheet.height, kerf, trim);
        const totalWaste = layouts.reduce(
          (sum, l) => sum + (sheet.width * sheet.height - l.usedArea), 0
        );
        if (totalWaste < bestWaste) {
          bestWaste = totalWaste;
          bestLayouts = layouts;
          bestSheet = sheet;
          bestUnplaced = unplaced;
        }
      }

      if (!bestLayouts) continue;

      const sheetWidth = bestSheet.width;
      const sheetHeight = bestSheet.height;
      const thickness = flatParts[0]?.thickness ?? material?.thickness ?? 0;

      // Resolve the sheet size record once per material group.
      let sheetSizeId: string | undefined;
      let costPerSheet = 0;
      try {
        const widthCm = Math.round(sheetWidth / 10);
        const heightCm = Math.round(sheetHeight / 10);
        const sheet = await this.prisma.materialSheetSize.findFirst({
          where: { tenantId, materialId, widthCm, heightCm },
        });
        if (sheet) {
          sheetSizeId = sheet.id;
          costPerSheet = Number(sheet.costPerSheet || 0);
        }
      } catch {
        /* non-fatal */
      }
      if (costPerSheet <= 0) {
        costPerSheet = Number(material?.currentCost || material?.defaultCost || 0);
      }

      for (const layout of bestLayouts) {
        const batch = await this.prisma.cuttingBatch.create({
          data: {
            tenantId,
            orderId,
            materialId,
            sheetSizeId,
            sheetWidth,
            sheetHeight,
            status: 'generated',
            metricsJson: {
              runKey,
              runMode: 'SINGLE_ORDER',
              usedArea: layout.usedArea,
              wasteArea: sheetWidth * sheetHeight - layout.usedArea,
              thickness,
            },
          },
        });

        result.push({
          sheetId: batch.id,
          materialId,
          materialName: material?.name,
          materialCode: material?.code,
          imagePath: material?.imagePath,
          thickness,
          sheetWidth,
          sheetHeight,
          usedArea: layout.usedArea,
          wasteArea: sheetWidth * sheetHeight - layout.usedArea,
          wastePct: ((sheetWidth * sheetHeight - layout.usedArea) / (sheetWidth * sheetHeight) * 100),
          costPerSheet,
          totalCost: costPerSheet,
          unplacedCount: bestUnplaced,
          parts: layout.parts.map((part) => {
            const sourcePart = flatParts.find((p) => p.id === part.partId);
            const label = sourcePart?.labelJson as any;
            const eb = parseEdgeBand(label);
            return {
              partId: part.partId,
              partName: sourcePart?.partName,
              orderNumber: label?.orderNumber,
              configuredItemCode: label?.configuredItemCode || '',
              color: label?.color || sourcePart?.defaultColor,
              materialId: sourcePart?.materialId,
              x: part.x,
              y: part.y,
              width: part.width,
              height: part.height,
              rotated: part.rotated,
              grainDirection: sourcePart?.grainDirection || 'NONE',
              edgeBandSides: eb.sides,
              edgeBandThickness: eb.thickness,
            };
          }),
        });

        // Reserve one matching sheet-size row for this batch (best-effort).
        if (sheetSizeId) {
          try {
            await this.prisma.materialSheetSize.update({
              where: { id: sheetSizeId },
              data: { reservedQty: { increment: 1 } },
            });
          } catch {
            /* non-fatal — batch creation still succeeds */
          }
        }

        if (layout.parts.length > 0) {
          await this.prisma.cuttingLayout.createMany({
            data: layout.parts.map((part) => ({
              tenantId,
              batchId: batch.id,
              partId: part.partId,
              x: part.x,
              y: part.y,
              width: part.width,
              height: part.height,
              sheetIndex: 0,
              rotated: part.rotated,
            })),
          });
        }

        // result pushed above right after batch creation
      }
    }

    return result;
  }

  /**
   * Batch optimization across multiple orders.
   * Accepts an array of { orderId, items: [{ configuredItemId, quantity }] }.
   * Generates parts for all selected items, then nests them together
   * onto shared sheets grouped by material + thickness.
   */
  async batchOptimize(
    tenantId: string,
    selections: Array<{
      orderId: string;
      items: Array<{ configuredItemId: string; quantity: number }>;
    }>,
    machineId?: string,
  ) {
    const { kerf, trim, maxCutLength } = await this.resolveMachineProfile(tenantId, machineId);
    const runKey = randomUUID();
    const allParts: any[] = [];
    const selectedOrderIds = selections.map((selection) => selection.orderId);
    const priorBatchSheets = await this.prisma.cuttingBatch.findMany({
      where: { tenantId, orderId: null },
      include: { layouts: { include: { part: true } } },
    });
    const staleBatchIds = priorBatchSheets
      .filter((batch) => batch.layouts.some((layout) => selectedOrderIds.includes(layout.part.orderId)))
      .map((batch) => batch.id);
    for (const batch of priorBatchSheets.filter((b) => staleBatchIds.includes(b.id))) {
      await this.releaseSheetReservation(batch).catch(() => undefined);
    }
    if (staleBatchIds.length) {
      await this.prisma.cuttingLayout.deleteMany({ where: { batchId: { in: staleBatchIds }, tenantId } });
      await this.prisma.cuttingBatch.deleteMany({ where: { id: { in: staleBatchIds }, tenantId } });
    }

    for (const sel of selections) {
      const order = await this.prisma.productionOrder.findFirst({
        where: { id: sel.orderId, tenantId },
      });
      if (!order) continue;

      // Clean previous cutting data for this order
      await this.prisma.cuttingLayout.deleteMany({
        where: { batch: { orderId: sel.orderId, tenantId } },
      });
      await this.prisma.cuttingBatch.deleteMany({
        where: { tenantId, orderId: sel.orderId },
      });
      await this.prisma.cuttingPart.deleteMany({
        where: { tenantId, orderId: sel.orderId },
      });

      for (const itemSel of sel.items) {
        const configuredItem = await this.prisma.configuredItem.findFirst({
          where: { id: itemSel.configuredItemId, tenantId },
          include: { model: true },
        });
        if (!configuredItem) continue;

        const qty = Math.max(1, itemSel.quantity);
        const bomRows = await this.bomService.generateBOM(configuredItem.id, tenantId, {
          quantityOverride: qty,
          persistSnapshot: false,
        });

        for (const row of bomRows) {
          const r = row as any;
          if (!r.materialId || r.width <= 0 || r.height <= 0 || r.quantity <= 0) continue;
          if (r.isAccessory) continue;
          const mat = await this.prisma.material.findFirst({ where: { id: r.materialId } });
          const grain = (r.grainDirection && r.grainDirection !== 'NONE') ? r.grainDirection : (mat?.grainDirection || 'NONE');

          let cutWidth = r.width;
          let cutHeight = r.height;
          const ebThick = r.edgeBandThickness || 0;
          const ebSides = r.edgeBandSides || '';
          if (ebThick > 0 && ebSides) {
            if (ebSides === 'ALL' || ebSides === 'LW') {
              cutWidth -= 2 * ebThick;
              cutHeight -= 2 * ebThick;
            } else {
              if (ebSides.includes('L')) cutWidth -= 2 * ebThick;
              if (ebSides === 'L1' || ebSides === 'L1W') cutWidth -= ebThick;
              if (ebSides.includes('W')) cutHeight -= 2 * ebThick;
              if (ebSides === 'W1') cutHeight -= ebThick;
            }
            cutWidth = Math.max(1, cutWidth);
            cutHeight = Math.max(1, cutHeight);
          }

          const part = await this.prisma.cuttingPart.create({
            data: {
              tenantId,
              orderId: sel.orderId,
              configuredItemId: configuredItem.id,
              materialId: r.materialId,
              partName: r.partName,
              width: cutWidth,
              height: cutHeight,
              quantity: r.quantity,
              thickness: r.thickness ?? undefined,
              grainDirection: grain,
              partType: r.partType || 'WOOD',
              sourcingStrategy: r.sourcingStrategy || 'FABRICATE_ONLY',
              defaultColor: r.defaultColor,
              fabricationNotes: r.fabricationNotes,
              sheetRuleMaxWidth: r.sheetRuleMaxWidth,
              sheetRuleGroupBelow: r.sheetRuleGroupBelow,
              sheetRuleGroupAbove: r.sheetRuleGroupAbove,
              labelJson: {
                orderNumber: order.orderNumber,
                configuredItemCode: configuredItem.generatedCode,
                modelName: configuredItem.model.name,
                partName: r.partName,
                width: cutWidth,
                height: cutHeight,
                finishedWidth: r.width,
                finishedHeight: r.height,
                edgeBand: ebSides ? `${ebSides} ${ebThick}mm` : undefined,
                grain,
                partCategory: r.partCategory,
                partType: r.partType || 'WOOD',
                color: r.defaultColor,
                sourcingStrategy: r.sourcingStrategy,
              },
            },
          });
          allParts.push(part);
        }
      }
    }

    // Now nest ALL parts together, grouped by material + thickness
    const materialIds = [...new Set(allParts.map((p) => p.materialId))];
    const materials = await this.prisma.material.findMany({
      where: { tenantId, id: { in: materialIds } },
    });
    const materialMap = new Map<string, any>();
    for (const m of materials) materialMap.set(m.id, m);

    const partsByGroup = new Map<string, typeof allParts>();
    for (const part of allParts) {
      const thickness = part.thickness ?? materialMap.get(part.materialId)?.thickness ?? 0;
      const groupKey = `${part.materialId}__${thickness}`;
      const bucket = partsByGroup.get(groupKey) || [];
      for (let i = 0; i < part.quantity; i += 1) {
        bucket.push({ ...part, quantity: 1 });
      }
      partsByGroup.set(groupKey, bucket);
    }

    const result = [];

    for (const [groupKey, flatParts] of partsByGroup.entries()) {
      const [materialId] = groupKey.split('__');
      const material = materialMap.get(materialId);
      const grain = material?.grainDirection || 'NONE';

      let candidateSheets = [...STANDARD_SHEETS];
      if (material?.defaultSheetWidth && material?.defaultSheetHeight) {
        const rawW = material.defaultSheetWidth;
        const rawH = material.defaultSheetHeight;
        const matSheet = { width: Math.min(rawW, rawH), height: Math.max(rawW, rawH) };
        if (!candidateSheets.some(s => s.width === matSheet.width && s.height === matSheet.height)) {
          candidateSheets.push(matSheet);
        }
      }

      if (maxCutLength > 0) {
        candidateSheets = candidateSheets.filter(s => s.height <= maxCutLength);
        if (candidateSheets.length === 0) {
          candidateSheets = [{ width: Math.min(maxCutLength, 2100), height: maxCutLength }];
        }
      }

      const maxPartW = Math.max(...flatParts.map(p => Math.min(p.width, p.height)));
      const maxPartH = Math.max(...flatParts.map(p => Math.max(p.width, p.height)));
      const viableSheets = candidateSheets.filter(
        s => (s.width >= maxPartW && s.height >= maxPartH) || (s.width >= maxPartH && s.height >= maxPartW)
      );
      const sheetsToTry = viableSheets.length > 0 ? viableSheets : [candidateSheets[candidateSheets.length - 1]];

      let bestLayouts: Array<{ usedArea: number; parts: LayoutRow[] }> | null = null;
      let bestSheet = sheetsToTry[0];
      let bestWaste = Infinity;
      let bestUnplaced = 0;

      for (const sheet of sheetsToTry) {
        const nestParts: NestPart[] = flatParts.map((p) => ({
          id: p.id, width: p.width, height: p.height,
          grainDirection: (p as any).grainDirection || grain,
        }));
        const { sheets: layouts, unplaced } = this.runGuillotineNesting(nestParts, sheet.width, sheet.height, kerf, trim);
        const totalWaste = layouts.reduce((sum, l) => sum + (sheet.width * sheet.height - l.usedArea), 0);
        if (totalWaste < bestWaste) {
          bestWaste = totalWaste;
          bestLayouts = layouts;
          bestSheet = sheet;
          bestUnplaced = unplaced;
        }
      }

      if (!bestLayouts) continue;

      const sheetWidth = bestSheet.width;
      const sheetHeight = bestSheet.height;
      const thickness = flatParts[0]?.thickness ?? material?.thickness ?? 0;

      // Resolve the sheet size record once per material group.
      let sheetSizeId: string | undefined;
      let costPerSheet = 0;
      try {
        const widthCm = Math.round(sheetWidth / 10);
        const heightCm = Math.round(sheetHeight / 10);
        const sheet = await this.prisma.materialSheetSize.findFirst({
          where: { tenantId, materialId, widthCm, heightCm },
        });
        if (sheet) {
          sheetSizeId = sheet.id;
          costPerSheet = Number(sheet.costPerSheet || 0);
        }
      } catch {
        /* non-fatal */
      }
      if (costPerSheet <= 0) {
        costPerSheet = Number(material?.currentCost || material?.defaultCost || 0);
      }

      for (const layout of bestLayouts) {
        // For batch nesting, orderId is null since sheets span multiple orders
        const batch = await this.prisma.cuttingBatch.create({
          data: {
            tenantId,
            orderId: null,
            materialId,
            sheetSizeId,
            sheetWidth,
            sheetHeight,
            status: 'generated',
            metricsJson: {
              runKey,
              runMode: 'BATCH',
              usedArea: layout.usedArea,
              wasteArea: sheetWidth * sheetHeight - layout.usedArea,
              thickness,
              batchMode: true,
            },
          },
        });

        // Reserve matching sheet-size row (best-effort).
        if (sheetSizeId) {
          try {
            await this.prisma.materialSheetSize.update({
              where: { id: sheetSizeId },
              data: { reservedQty: { increment: 1 } },
            });
          } catch {
            /* non-fatal */
          }
        }

        if (layout.parts.length > 0) {
          await this.prisma.cuttingLayout.createMany({
            data: layout.parts.map((part) => ({
              tenantId,
              batchId: batch.id,
              partId: part.partId,
              x: part.x,
              y: part.y,
              width: part.width,
              height: part.height,
              sheetIndex: 0,
              rotated: part.rotated,
            })),
          });
        }

        result.push({
          sheetId: batch.id,
          materialId,
          materialName: material?.name,
          materialCode: material?.code,
          imagePath: material?.imagePath,
          thickness,
          sheetWidth,
          sheetHeight,
          usedArea: layout.usedArea,
          wasteArea: sheetWidth * sheetHeight - layout.usedArea,
          wastePct: ((sheetWidth * sheetHeight - layout.usedArea) / (sheetWidth * sheetHeight) * 100),
          costPerSheet,
          totalCost: costPerSheet,
          unplacedCount: bestUnplaced,
          parts: layout.parts.map((part) => {
            const sourcePart = flatParts.find((p) => p.id === part.partId);
            const label = sourcePart?.labelJson as any;
            const eb = parseEdgeBand(label);
            return {
              partId: part.partId,
              partName: sourcePart?.partName,
              orderNumber: label?.orderNumber || '?',
              configuredItemCode: label?.configuredItemCode || '',
              color: label?.color || sourcePart?.defaultColor,
              materialId: sourcePart?.materialId,
              x: part.x,
              y: part.y,
              width: part.width,
              height: part.height,
              rotated: part.rotated,
              grainDirection: sourcePart?.grainDirection || 'NONE',
              edgeBandSides: eb.sides,
              edgeBandThickness: eb.thickness,
            };
          }),
        });
      }
    }

    return result;
  }

  async getBatch(batchId: string, tenantId: string) {
    const batch = await this.prisma.cuttingBatch.findFirst({
      where: { id: batchId, tenantId },
      include: { material: true },
    });
    if (!batch) throw new NotFoundException('Batch not found');
    const runKey = (batch.metricsJson as any)?.runKey;
    const batches = await this.findBatchesForRun(batchId, tenantId, runKey);
    return this.toSheetLayouts(batches);
  }

  private async findBatchesForRun(batchId: string, tenantId: string, runKey?: string | null) {
    const where: any = runKey
      ? { tenantId, metricsJson: { path: ['runKey'], equals: runKey } }
      : { tenantId, id: batchId };
    return this.prisma.cuttingBatch.findMany({
      where,
      include: {
        material: true,
        order: { select: { orderNumber: true, clientName: true } },
        layouts: {
          include: { part: { include: { material: true } } },
          orderBy: [{ y: 'asc' }, { x: 'asc' }],
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  private toSheetLayouts(batches: any[]) {
    return batches.map((batch) => {
      const usedArea = Number((batch.metricsJson as any)?.usedArea || 0);
      const wasteArea = Number((batch.metricsJson as any)?.wasteArea || batch.sheetWidth * batch.sheetHeight - usedArea);
      const thickness = Number((batch.metricsJson as any)?.thickness || batch.layouts?.[0]?.part?.thickness || 0);
      return {
        sheetId: batch.id,
        materialId: batch.materialId,
        materialName: batch.material?.name,
        materialCode: batch.material?.code,
        imagePath: batch.material?.imagePath,
        thickness,
        sheetWidth: batch.sheetWidth,
        sheetHeight: batch.sheetHeight,
        usedArea,
        wasteArea,
        wastePct: batch.sheetWidth * batch.sheetHeight > 0
          ? (wasteArea / (batch.sheetWidth * batch.sheetHeight)) * 100
          : 0,
        parts: (batch.layouts || []).map((layout: any) => {
          const part = layout.part;
          const label = (part?.labelJson as any) || {};
          const eb = parseEdgeBand(label);
          return {
            partId: part?.id || layout.partId,
            partName: part?.partName,
            orderNumber: label.orderNumber || batch.order?.orderNumber,
            configuredItemCode: label.configuredItemCode || '',
            color: label.color || part?.defaultColor,
            materialId: part?.materialId,
            grainDirection: part?.grainDirection,
            edgeBandSides: eb.sides || label.edgeBand,
            edgeBandThickness: eb.thickness,
            x: layout.x,
            y: layout.y,
            width: part?.width || 0,
            height: part?.height || 0,
            rotated: layout.rotated,
          };
        }),
      };
    });
  }

  private async releaseSheetReservation(batch: { tenantId: string; materialId: string; sheetWidth: number; sheetHeight: number }) {
    const widthCm = Math.round((batch.sheetWidth || 0) / 10);
    const heightCm = Math.round((batch.sheetHeight || 0) / 10);
    if (widthCm <= 0 || heightCm <= 0) return;
    const sheet = await this.prisma.materialSheetSize.findFirst({
      where: { tenantId: batch.tenantId, materialId: batch.materialId, widthCm, heightCm },
    });
    if (sheet && sheet.reservedQty > 0) {
      await this.prisma.materialSheetSize.update({
        where: { id: sheet.id },
        data: { reservedQty: { decrement: 1 } },
      });
    }
  }

  /**
   * Dry-run nesting: runs the cutting optimizer on BOM rows WITHOUT writing to the database.
   * Returns exact sheet counts, waste %, and costs per material group.
   */
  async dryRunNesting(bomRows: any[], tenantId: string, machineId?: string) {
    const { kerf, trim, maxCutLength } = await this.resolveMachineProfile(tenantId, machineId);

    // Filter to only cuttable panel parts (skip accessories, zero-dimension, metal-only)
    const cuttableParts: Array<{
      id: string;
      materialId: string;
      partName: string;
      partCategory: string;
      width: number;
      height: number;
      quantity: number;
      thickness: number;
      grainDirection: string;
      edgeBandThickness: number;
      edgeBandSides: string;
      partType: string;
    }> = [];

    let idx = 0;
    for (const row of bomRows) {
      if (!row.materialId || row.width <= 0 || row.height <= 0 || row.quantity <= 0) continue;
      if (row.isAccessory) continue;

      // Apply edge banding deductions to cutting dimensions
      let cutWidth = row.width;
      let cutHeight = row.height;
      const ebThick = row.edgeBandThickness || 0;
      const ebSides = row.edgeBandSides || '';
      if (ebThick > 0 && ebSides) {
        if (ebSides === 'ALL' || ebSides === 'LW') {
          cutWidth -= 2 * ebThick;
          cutHeight -= 2 * ebThick;
        } else {
          if (ebSides.includes('L')) cutWidth -= 2 * ebThick;
          if (ebSides === 'L1' || ebSides === 'L1W') cutWidth -= ebThick;
          if (ebSides.includes('W')) cutHeight -= 2 * ebThick;
          if (ebSides === 'W1') cutHeight -= ebThick;
        }
        cutWidth = Math.max(1, cutWidth);
        cutHeight = Math.max(1, cutHeight);
      }

      cuttableParts.push({
        id: `dry-${idx++}`,
        materialId: row.materialId,
        partName: row.partName,
        partCategory: row.partCategory || 'PANEL',
        width: cutWidth,
        height: cutHeight,
        quantity: row.quantity,
        thickness: row.thickness ?? 0,
        grainDirection: row.grainDirection || 'NONE',
        edgeBandThickness: ebThick,
        edgeBandSides: ebSides,
        partType: row.partType || 'WOOD',
      });
    }

    if (cuttableParts.length === 0) return [];

    // Fetch materials with sheet sizes
    const materialIds = [...new Set(cuttableParts.map((p) => p.materialId))];
    const materials = await this.prisma.material.findMany({
      where: { tenantId, id: { in: materialIds } },
      include: { sheetSizes: { orderBy: [{ priority: 'asc' }, { widthCm: 'asc' }] } },
    });
    const materialMap = new Map<string, any>();
    for (const m of materials) materialMap.set(m.id, m);

    // Group by materialId + thickness
    const partsByGroup = new Map<string, typeof cuttableParts>();
    for (const part of cuttableParts) {
      const thickness = part.thickness || materialMap.get(part.materialId)?.thickness || 0;
      const groupKey = `${part.materialId}__${thickness}`;
      const bucket = partsByGroup.get(groupKey) || [];
      // Expand quantity into individual pieces for nesting
      for (let i = 0; i < part.quantity; i++) {
        bucket.push({ ...part, quantity: 1, id: `${part.id}-${i}` });
      }
      partsByGroup.set(groupKey, bucket);
    }

    const result: Array<{
      materialId: string;
      materialName: string;
      materialCode: string;
      thickness: number;
      sheetWidth: number;
      sheetHeight: number;
      sheetCount: number;
      totalPartsNested: number;
      usedArea: number;
      wasteArea: number;
      wastePct: number;
      costPerSheet: number;
      totalSheetCost: number;
      unplacedCount: number;
      // Phase 5 (parametric-bom-cost spec §7.3): per-sheet layouts in the same
      // shape CuttingOptimizationPage already consumes, so the PCO Preview
      // Nesting modal can reuse the SheetLayoutViewer component.
      layouts: Array<{
        sheetId: string;
        materialId: string;
        materialName: string;
        materialCode: string;
        thickness: number;
        sheetWidth: number;
        sheetHeight: number;
        trimSize: number;
        kerfWidth: number;
        usedArea: number;
        wasteArea: number;
        wastePct: number;
        parts: Array<{
          partId: string;
          partName?: string;
          partCategory?: string;
          configuredItemCode?: string;
          color?: string;
          orderNumber?: string;
          materialId?: string;
          grainDirection?: string;
          edgeBandSides?: string;
          edgeBandThickness?: number;
          x: number;
          y: number;
          width: number;
          height: number;
          rotated: boolean;
        }>;
      }>;
    }> = [];

    for (const [groupKey, flatParts] of partsByGroup.entries()) {
      const [materialId, thicknessStr] = groupKey.split('__');
      const material = materialMap.get(materialId);
      const grain = material?.grainDirection || 'NONE';
      const thickness = Number(thicknessStr) || 0;

      // Determine candidate sheet sizes
      let candidateSheets = [...STANDARD_SHEETS];
      if (material?.defaultSheetWidth && material?.defaultSheetHeight) {
        // Normalize to landscape (width ≤ height) — grain runs along the
        // longer dimension which is always the height in our coordinate system.
        const rawW = material.defaultSheetWidth;
        const rawH = material.defaultSheetHeight;
        const matSheet = { width: Math.min(rawW, rawH), height: Math.max(rawW, rawH) };
        // Add material-specific sheet only if not already in the list
        if (!candidateSheets.some(s => s.width === matSheet.width && s.height === matSheet.height)) {
          candidateSheets.push(matSheet);
        }
      }

      // Also add sheet sizes from DB
      if (material?.sheetSizes?.length) {
        for (const ss of material.sheetSizes) {
          const w = ss.widthCm * 10; // cm to mm
          const h = ss.heightCm * 10;
          // Normalize to landscape
          const nw = Math.min(w, h);
          const nh = Math.max(w, h);
          if (!candidateSheets.some((s) => s.width === nw && s.height === nh)) {
            candidateSheets.push({ width: nw, height: nh });
          }
        }
      }

      if (maxCutLength > 0) {
        candidateSheets = candidateSheets.filter(s => s.height <= maxCutLength);
        if (candidateSheets.length === 0) {
          candidateSheets = [{ width: Math.min(maxCutLength, 2100), height: maxCutLength }];
        }
      }

      const maxPartW = Math.max(...flatParts.map((p) => Math.min(p.width, p.height)));
      const maxPartH = Math.max(...flatParts.map((p) => Math.max(p.width, p.height)));
      const viableSheets = candidateSheets.filter(
        (s) => (s.width >= maxPartW && s.height >= maxPartH) || (s.width >= maxPartH && s.height >= maxPartW),
      );
      const sheetsToTry = viableSheets.length > 0 ? viableSheets : [candidateSheets[candidateSheets.length - 1]];

      // Run nesting for each candidate, pick best
      let bestLayouts: Array<{ usedArea: number; parts: LayoutRow[] }> | null = null;
      let bestSheet = sheetsToTry[0];
      let bestWaste = Infinity;
      let bestUnplaced = 0;

      for (const sheet of sheetsToTry) {
        const nestParts: NestPart[] = flatParts.map((p) => ({
          id: p.id,
          width: p.width,
          height: p.height,
          grainDirection: p.grainDirection || grain,
        }));
        const { sheets: layouts, unplaced } = this.runGuillotineNesting(nestParts, sheet.width, sheet.height, kerf, trim);
        const totalWaste = layouts.reduce((sum, l) => sum + (sheet.width * sheet.height - l.usedArea), 0);
        if (totalWaste < bestWaste) {
          bestWaste = totalWaste;
          bestLayouts = layouts;
          bestSheet = sheet;
          bestUnplaced = unplaced;
        }
      }

      if (!bestLayouts) continue;

      const sheetWidth = bestSheet.width;
      const sheetHeight = bestSheet.height;
      const sheetArea = sheetWidth * sheetHeight;
      const sheetCount = bestLayouts.length;
      const totalUsedArea = bestLayouts.reduce((s, l) => s + l.usedArea, 0);
      const totalWasteArea = sheetCount * sheetArea - totalUsedArea;
      const wastePct = sheetCount > 0 ? (totalWasteArea / (sheetCount * sheetArea)) * 100 : 0;
      const totalPartsNested = bestLayouts.reduce((s, l) => s + l.parts.length, 0);

      // Determine cost per sheet
      const sheet = material?.sheetSizes?.[0];
      const costPerSheet = Number(sheet?.costPerSheet || material?.currentCost || material?.defaultCost || 0);

      result.push({
        materialId,
        materialName: material?.name || '?',
        materialCode: material?.code || '?',
        thickness,
        sheetWidth,
        sheetHeight,
        sheetCount,
        totalPartsNested,
        usedArea: totalUsedArea,
        wasteArea: totalWasteArea,
        wastePct,
        costPerSheet,
        totalSheetCost: sheetCount * costPerSheet,
        unplacedCount: bestUnplaced,
        layouts: bestLayouts.map((layout, idx) => {
          const sheetArea = sheetWidth * sheetHeight;
          return {
            sheetId: `dry-${materialId}-${thickness}-${idx}`,
            materialId,
            materialName: material?.name || '?',
            materialCode: material?.code || '?',
            imagePath: material?.imagePath,
            thickness,
            sheetWidth,
            sheetHeight,
            trimSize: trim,
            kerfWidth: kerf,
            usedArea: layout.usedArea,
            wasteArea: sheetArea - layout.usedArea,
            wastePct: sheetArea > 0 ? ((sheetArea - layout.usedArea) / sheetArea) * 100 : 0,
            parts: layout.parts.map((p) => {
              const sourceId = String(p.partId).split('-').slice(0, -1).join('-');
              const source = flatParts.find((fp) => fp.id === p.partId)
                ?? flatParts.find((fp) => fp.id === sourceId);
              return {
                partId: p.partId,
                partName: source?.partName,
                partCategory: (source as any)?.partCategory,
                materialId: source?.materialId,
                grainDirection: source?.grainDirection,
                edgeBandSides: source?.edgeBandSides,
                edgeBandThickness: source?.edgeBandThickness,
                x: p.x,
                y: p.y,
                width: p.width,
                height: p.height,
                rotated: p.rotated,
              };
            }),
          };
        }),
      });
    }

    return result;
  }

  /**
   * Guillotine Nesting Algorithm — compatible with beam saws (SCM Gabbiani S).
   *
   * Every cut is a full edge-to-edge guillotine cut, producing layouts that
   * can be physically executed on a panel beam saw.
   *
   * Strategy: Best Short Side Fit (BSSF) selection with Shorter Leftover
   * Axis (SLA) split rule.  Parts are sorted by area (largest first).
   *
   * @param kerf  Blade width in mm (material lost per cut)
   * @param trim  Edge trim in mm per side (initial edge-cleaning cuts)
   */
  private runGuillotineNesting(
    parts: NestPart[],
    sheetWidth: number,
    sheetHeight: number,
    kerf: number = KERF_WIDTH,
    trim: number = TRIM_SIZE,
  ): { sheets: Array<{ usedArea: number; parts: LayoutRow[] }>; unplaced: number } {
    // Sort by area descending — place large parts first for better utilisation
    const sorted = [...parts].sort(
      (a, b) => b.width * b.height - a.width * a.height || b.height - a.height,
    );

    const sheets: Array<{ usedArea: number; parts: LayoutRow[] }> = [];
    const remaining = [...sorted];

    while (remaining.length > 0) {
      // Usable area after edge-trim cuts
      const usableW = sheetWidth - 2 * trim;
      const usableH = sheetHeight - 2 * trim;
      if (usableW <= 0 || usableH <= 0) break;

      // Free rectangles — start with the full usable area
      type FreeRect = { x: number; y: number; w: number; h: number };
      const freeRects: FreeRect[] = [
        { x: trim, y: trim, w: usableW, h: usableH },
      ];

      const placed: LayoutRow[] = [];
      let usedArea = 0;
      const placedIndices: number[] = [];

      // Try to place each remaining part into the current sheet
      for (let pi = 0; pi < remaining.length; pi++) {
        const part = remaining[pi];
        // Grain interpretation:
        //   Sheets are PORTRAIT (height > width). Grain runs along the sheet's
        //   HEIGHT (Y axis = the longer dimension, e.g. 2800mm on a 2100×2800 sheet).
        //
        //   - NONE: part can be placed in any orientation (rotatable).
        //   - LENGTH: the part's H dimension (height as authored in the BOM
        //     formula) must align with the sheet's grain (Y axis). Place
        //     WITHOUT rotation (H stays on Y). Rotation is forbidden.
        //   - WIDTH: the part's W dimension (width as authored) must align
        //     with the sheet's grain (Y axis). Part MUST be rotated so W
        //     goes to Y. Non-rotated placement is forbidden.
        const grain = part.grainDirection || 'NONE';
        const canPlaceNormal = grain !== 'WIDTH';   // normal = W→X, H→Y
        const canPlaceRotated = grain !== 'LENGTH'; // rotated = H→X, W→Y

        // Find the best-fitting free rectangle (Best Short Side Fit)
        let bestScore = Infinity;
        let bestRectIdx = -1;
        let bestRotated = false;

        for (let ri = 0; ri < freeRects.length; ri++) {
          const rect = freeRects[ri];

          // Normal orientation (W along X, H along Y — H aligns with grain)
          if (canPlaceNormal && part.width <= rect.w && part.height <= rect.h) {
            const shortSide = Math.min(rect.w - part.width, rect.h - part.height);
            if (shortSide < bestScore) {
              bestScore = shortSide;
              bestRectIdx = ri;
              bestRotated = false;
            }
          }

          // Rotated orientation (H along X, W along Y — W aligns with grain)
          if (canPlaceRotated && part.height <= rect.w && part.width <= rect.h) {
            const shortSide = Math.min(rect.w - part.height, rect.h - part.width);
            if (shortSide < bestScore) {
              bestScore = shortSide;
              bestRectIdx = ri;
              bestRotated = true;
            }
          }
        }

        if (bestRectIdx < 0) continue; // Part doesn't fit on this sheet

        const rect = freeRects[bestRectIdx];
        const pw = bestRotated ? part.height : part.width;
        const ph = bestRotated ? part.width : part.height;

        // Place the part at the top-left corner of the free rectangle
        placed.push({
          partId: part.id,
          x: rect.x,
          y: rect.y,
          rotated: bestRotated,
          width: pw,
          height: ph,
        });
        usedArea += pw * ph;
        placedIndices.push(pi);

        // ── Guillotine split ──────────────────────────────────────────
        // Remove the used rectangle
        freeRects.splice(bestRectIdx, 1);

        // Remaining space after part + kerf (saw blade width)
        const rightW = rect.w - pw - kerf;
        const bottomH = rect.h - ph - kerf;

        // Shorter Leftover Axis (SLA) split rule:
        // Choose the split that makes the larger remaining rectangle
        // as "square" as possible (maximise its shorter dimension).
        //
        // Option A — Horizontal split:
        //   Right rect:  (pw+kerf..rect.w) × (0..ph)       → only part height
        //   Bottom rect:  (0..rect.w) × (ph+kerf..rect.h)  → full width
        //
        // Option B — Vertical split:
        //   Right rect:  (pw+kerf..rect.w) × (0..rect.h)   → full height
        //   Bottom rect:  (0..pw) × (ph+kerf..rect.h)      → only part width

        if (rightW > 0 || bottomH > 0) {
          // Compute the shorter dimension of each split's larger rectangle
          const hSplitMinDim = Math.min(
            bottomH > 0 ? Math.min(rect.w, bottomH) : 0,
            rightW > 0 ? Math.min(rightW, ph) : 0,
          );
          const vSplitMinDim = Math.min(
            rightW > 0 ? Math.min(rightW, rect.h) : 0,
            bottomH > 0 ? Math.min(pw, bottomH) : 0,
          );

          // Compare areas of the larger rectangle for each split option
          const hLargerArea = Math.max(
            bottomH > 0 ? rect.w * bottomH : 0,
            rightW > 0 ? rightW * ph : 0,
          );
          const vLargerArea = Math.max(
            rightW > 0 ? rightW * rect.h : 0,
            bottomH > 0 ? pw * bottomH : 0,
          );

          const useHorizontalSplit = hLargerArea >= vLargerArea;

          if (useHorizontalSplit) {
            // Horizontal split: bottom rect gets full width
            if (rightW > 0 && ph > 0) {
              freeRects.push({ x: rect.x + pw + kerf, y: rect.y, w: rightW, h: ph });
            }
            if (bottomH > 0 && rect.w > 0) {
              freeRects.push({ x: rect.x, y: rect.y + ph + kerf, w: rect.w, h: bottomH });
            }
          } else {
            // Vertical split: right rect gets full height
            if (rightW > 0 && rect.h > 0) {
              freeRects.push({ x: rect.x + pw + kerf, y: rect.y, w: rightW, h: rect.h });
            }
            if (bottomH > 0 && pw > 0) {
              freeRects.push({ x: rect.x, y: rect.y + ph + kerf, w: pw, h: bottomH });
            }
          }
        }
      }

      // Remove placed parts from remaining (reverse order to preserve indices)
      for (let i = placedIndices.length - 1; i >= 0; i--) {
        remaining.splice(placedIndices[i], 1);
      }

      if (placed.length === 0) break; // Nothing fits — stop

      sheets.push({ usedArea, parts: placed });
    }

    return { sheets, unplaced: remaining.length };
  }

  // ─── Machine-aware helpers ────────────────────────────────

  async listRecentBatches(tenantId: string) {
    const batches = await this.prisma.cuttingBatch.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        material: { select: { code: true, name: true } },
        order: { select: { orderNumber: true } },
        layouts: { select: { partId: true } },
      },
    });
    const grouped = new Map<string, any>();
    for (const batch of batches) {
      const metrics = (batch.metricsJson as any) || {};
      const key = metrics.runKey || batch.id;
      const existing = grouped.get(key);
      const batchPartCount = batch.layouts.length || metrics.partCount || 0;
      if (existing) {
        existing.sheetCount += 1;
        existing.partCount += batchPartCount;
        if (!existing.materialCodes.includes(batch.material?.code || batch.material?.name || 'material')) {
          existing.materialCodes.push(batch.material?.code || batch.material?.name || 'material');
        }
        continue;
      }
      grouped.set(key, {
        ...batch,
        runKey: key,
        sheetCount: 1,
        partCount: batchPartCount,
        materialCodes: [batch.material?.code || batch.material?.name || 'material'],
      });
    }
    return Array.from(grouped.values()).slice(0, 30).map((batch) => ({
      ...batch,
      material: {
        code: batch.materialCodes.join(', '),
        name: batch.materialCodes.join(', '),
      },
    }));
  }

  /**
   * Read machine profile from Machine.metadata when given.
   * Falls back to the default SCM Gabbiani S profile when no machine is selected
   * or a value is missing/invalid.
   */
  private async resolveMachineProfile(
    tenantId: string,
    machineId?: string,
  ): Promise<{ kerf: number; trim: number; maxCutLength: number }> {
    const fallback = { kerf: KERF_WIDTH, trim: TRIM_SIZE, maxCutLength: 0 };
    if (!machineId) return fallback;
    const machine = await this.prisma.machine.findFirst({
      where: { id: machineId, tenantId },
      select: { metadata: true },
    });
    const meta = (machine?.metadata as any) || {};
    const k = Number(meta.kerfMm);
    const t = Number(meta.trimMm);
    const mcl = Number(meta.maxCutLengthMm);
    return {
      kerf: Number.isFinite(k) && k >= 0 ? k : fallback.kerf,
      trim: Number.isFinite(t) && t >= 0 ? t : fallback.trim,
      maxCutLength: Number.isFinite(mcl) && mcl > 0 ? mcl : fallback.maxCutLength,
    };
  }

  /**
   * Export a SCM Gabbiani / Maestro Ottimo compatible CSV feeder.
   * Columns (semicolon-delimited): Reference;Length;Width;Thickness;Qty;Material;Grain;Label
   * Grain: 1 = fixed orientation, 0 = rotatable. Length = part's longer side.
   */
  async exportGabbianiCsv(batchId: string, tenantId: string): Promise<string> {
    const batch = await this.prisma.cuttingBatch.findFirst({
      where: { id: batchId, tenantId },
    });
    if (!batch) throw new NotFoundException('Cutting batch not found');
    const batches = await this.findBatchesForRun(batchId, tenantId, (batch.metricsJson as any)?.runKey);

    // Deduplicate parts by id (multiple layouts can reference one part).
    const byPart = new Map<string, any>();
    for (const runBatch of batches) {
      for (const layout of runBatch.layouts) {
        const p = layout.part;
        if (p && !byPart.has(p.id)) byPart.set(p.id, p);
      }
    }

    const rows: string[] = ['Reference;Length;Width;Thickness;Qty;Material;Grain;Label'];
    for (const p of byPart.values()) {
      const long = Math.max(p.width, p.height);
      const short = Math.min(p.width, p.height);
      const grainFixed = p.grainDirection && p.grainDirection !== 'NONE' ? 1 : 0;
      const materialCode = p.material?.code || '';
      const label = `${(p.labelJson as any)?.configuredItemCode || ''} ${p.partName || ''}`.trim();
      const ref = p.id.slice(0, 8);
      const line = [
        ref,
        Math.round(long),
        Math.round(short),
        Math.round(p.thickness || 0),
        p.quantity,
        materialCode,
        grainFixed,
        label.replace(/;/g, ','),
      ].join(';');
      rows.push(line);
    }
    return rows.join('\r\n') + '\r\n';
  }

  /**
   * Generate a printable HTML page with labels for all parts in a cutting batch.
   * Each label contains: order number, item code, part name, dimensions, edge band, grain, material.
   * Designed for 70×35mm label printers or A4 sheets with multiple labels.
   */
  async generateLabelsPdf(batchId: string, tenantId: string): Promise<string> {
    const batch = await this.prisma.cuttingBatch.findFirst({
      where: { id: batchId, tenantId },
      include: { order: { select: { orderNumber: true, clientName: true } } },
    });
    if (!batch) throw new NotFoundException('Cutting batch not found');
    const batches = await this.findBatchesForRun(batchId, tenantId, (batch.metricsJson as any)?.runKey);

    // Collect unique parts with their quantities
    const byPart = new Map<string, any>();
    for (const runBatch of batches) {
      for (const layout of runBatch.layouts) {
        const p = layout.part;
        if (p && !byPart.has(p.id)) byPart.set(p.id, p);
      }
    }

    const parts = Array.from(byPart.values());
    const labels = parts.flatMap((p: any) => {
      const lbl = (p.labelJson as any) || {};
      const entries = [];
      for (let i = 0; i < (p.quantity || 1); i++) {
        entries.push({
          orderNumber: lbl.orderNumber || batch.order?.orderNumber || '—',
          clientName: batch.order?.clientName || '',
          itemCode: lbl.configuredItemCode || '',
          modelName: lbl.modelName || '',
          partName: p.partName || lbl.partName || '',
          width: p.width,
          height: p.height,
          finishedWidth: lbl.finishedWidth || p.width,
          finishedHeight: lbl.finishedHeight || p.height,
          thickness: p.thickness || 0,
          material: p.material?.code || p.material?.name || '',
          grain: p.grainDirection || 'NONE',
          edgeBand: lbl.edgeBand || '',
          partCategory: lbl.partCategory || '',
          color: lbl.color || p.defaultColor || '',
          pieceNum: i + 1,
          totalPieces: p.quantity || 1,
        });
      }
      return entries;
    });

    // Generate printable HTML
    const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Cut Part Labels — Batch ${batchId.slice(0, 8)}</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: Arial, sans-serif; font-size: 9pt; }
  .label-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4mm; padding: 8mm; }
  .label {
    border: 0.5pt solid #333; border-radius: 2mm; padding: 3mm;
    page-break-inside: avoid; height: 35mm; overflow: hidden;
  }
  .label-header { font-weight: 700; font-size: 10pt; margin-bottom: 1mm; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .label-row { display: flex; justify-content: space-between; font-size: 8pt; line-height: 1.4; }
  .label-dims { font-weight: 700; font-size: 11pt; text-align: center; margin: 1.5mm 0; }
  .label-meta { font-size: 7pt; color: #555; }
  .label-eb { background: #ffd43b; color: #000; padding: 0.5mm 2mm; border-radius: 1mm; font-size: 7pt; font-weight: 700; display: inline-block; }
  .label-grain { font-size: 8pt; }
  @media print {
    .label-grid { padding: 2mm; gap: 2mm; }
    .no-print { display: none; }
  }
</style></head><body>
<div class="no-print" style="padding:10px;background:#f5f5f5;text-align:center;font-size:12pt;">
  <strong>🏷️ ${labels.length} Labels</strong> — ${batch.order?.orderNumber || 'Batch'} · ${parts.length} unique parts
  <button onclick="window.print()" style="margin-left:16px;padding:6px 16px;font-size:11pt;cursor:pointer;">🖨️ Print</button>
</div>
<div class="label-grid">
${labels.map(l => `  <div class="label">
    <div class="label-header">${l.orderNumber} · ${l.itemCode}</div>
    <div class="label-row"><span>${l.partName}</span><span class="label-meta">${l.pieceNum}/${l.totalPieces}</span></div>
    <div class="label-dims">${l.width} × ${l.height} × ${l.thickness}mm</div>
    <div class="label-row">
      <span>${l.material}</span>
      ${l.edgeBand ? `<span class="label-eb">${l.edgeBand}</span>` : ''}
      ${l.grain !== 'NONE' ? `<span class="label-grain">${l.grain === 'LENGTH' ? '↔ L' : '↕ W'}</span>` : ''}
    </div>
    <div class="label-meta">${l.modelName}${l.color ? ' · ' + l.color : ''}</div>
  </div>`).join('\n')}
</div></body></html>`;

    return html;
  }

  listCncExportFormats(): CncFormatMeta[] {
    return this.postProcessors.listFormats();
  }

  exportCncFromPayload(
    format: string,
    sheets: CncSheetJob[],
    baseName = 'cnc-export',
    options?: CncExportOptions,
  ): CncExportResult {
    return this.postProcessors.exportSheets(format, sheets, baseName, options);
  }

  async exportCncBatch(
    format: string,
    batchId: string,
    tenantId: string,
    options?: CncExportOptions,
  ): Promise<CncExportResult> {
    const batch = await this.prisma.cuttingBatch.findFirst({
      where: { id: batchId, tenantId },
    });
    if (!batch) throw new NotFoundException('Cutting batch not found');

    const batches = await this.findBatchesForRun(batchId, tenantId, (batch.metricsJson as any)?.runKey);
    const layouts = this.toSheetLayouts(batches);

    const sheetJobs: CncSheetJob[] = layouts.map((sheet, idx) => ({
      sheetId: sheet.sheetId,
      sheetIndex: idx + 1,
      materialCode: sheet.materialCode || sheet.materialName || 'MAT',
      materialName: sheet.materialName || sheet.materialCode || 'Material',
      thickness: sheet.thickness || 18,
      sheetWidth: sheet.sheetWidth,
      sheetHeight: sheet.sheetHeight,
      kerfWidth: KERF_WIDTH,
      trimSize: TRIM_SIZE,
      parts: (sheet.parts || []).map((p: any) => ({
        partId: p.partId,
        partName: p.partName || 'Part',
        orderNumber: p.orderNumber,
        configuredItemCode: p.configuredItemCode,
        materialCode: sheet.materialCode,
        x: p.x || 0,
        y: p.y || 0,
        width: p.width || 0,
        height: p.height || 0,
        thickness: sheet.thickness || 18,
        rotated: Boolean(p.rotated),
        grainDirection: p.grainDirection,
        edgeBandSides: p.edgeBandSides,
        edgeBandThickness: p.edgeBandThickness,
      })),
    }));

    return this.postProcessors.exportSheets(
      format,
      sheetJobs,
      `cutting-${batchId.slice(0, 8)}`,
      options,
    );
  }
}
