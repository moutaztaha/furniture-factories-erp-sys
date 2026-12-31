import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  BomPreviewRow,
  ThicknessSubResult,
  ThicknessSuggestion,
  isCheckableRow,
} from './bom-rules.types';

/**
 * When the requested material has zero tenant-wide stock, finds alternatives
 * (same colorVariantGroup, stocked) at a matching thickness — either a single
 * sheet or a layered combination up to `maxLayers` — sorted by cost.
 */
@Injectable()
export class ThicknessSubstituterService {
  constructor(private readonly prisma: PrismaService) {}

  async suggest(
    tenantId: string,
    rows: BomPreviewRow[],
    settings: { thicknessToleranceMm: number; maxLayers: number },
  ): Promise<ThicknessSubResult[]> {
    const tolerance = settings.thicknessToleranceMm ?? 2;
    const maxLayers = Math.max(1, Math.min(4, settings.maxLayers ?? 2));

    const checkable = rows.filter(isCheckableRow);
    if (!checkable.length) return [];

    // Gather requested materials with their color group & thickness.
    const reqMaterialIds = Array.from(new Set(checkable.map((r) => r.materialId!)));
    const reqMaterials = await this.prisma.material.findMany({
      where: { tenantId, id: { in: reqMaterialIds } },
      select: { id: true, thickness: true, colorVariantGroup: true },
    });
    const reqMap = new Map(reqMaterials.map((m) => [m.id, m]));

    // Aggregate stock per requested material.
    const stockForReq = await this.prisma.stockLevel.groupBy({
      by: ['materialId'],
      where: { tenantId, materialId: { in: reqMaterialIds } },
      _sum: { quantityAvailable: true },
    });
    const stockMap = new Map(stockForReq.map((s) => [s.materialId, s._sum.quantityAvailable || 0]));

    // Collect distinct color groups we actually need to search.
    const neededGroups = Array.from(
      new Set(
        reqMaterials
          .filter((m) => m.colorVariantGroup && (stockMap.get(m.id) ?? 0) <= 0)
          .map((m) => m.colorVariantGroup!),
      ),
    );

    // Short-circuit: nothing to enumerate.
    if (!neededGroups.length) {
      return checkable.map((row) => ({
        bomPartId: row.bomPartId || '',
        partName: row.partName,
        requestedThickness: row.thickness ?? 0,
        colorVariantGroup: reqMap.get(row.materialId!)?.colorVariantGroup ?? null,
        outOfStock: false,
        suggestions: [],
      }));
    }

    // Load all candidate materials in those color groups.
    const candidateMaterials = await this.prisma.material.findMany({
      where: {
        tenantId,
        colorVariantGroup: { in: neededGroups },
      },
      select: {
        id: true,
        code: true,
        name: true,
        thickness: true,
        colorVariantGroup: true,
        currentCost: true,
        defaultCost: true,
        defaultSheetWidth: true,
        defaultSheetHeight: true,
      },
    });

    const candidateIds = candidateMaterials.map((c) => c.id);
    const candidateStock = await this.prisma.stockLevel.groupBy({
      by: ['materialId'],
      where: { tenantId, materialId: { in: candidateIds } },
      _sum: { quantityAvailable: true },
    });
    const candidateStockMap = new Map(
      candidateStock.map((s) => [s.materialId, s._sum.quantityAvailable || 0]),
    );

    const sheetSizes = candidateIds.length
      ? await this.prisma.materialSheetSize.findMany({
          where: { tenantId, materialId: { in: candidateIds } },
          orderBy: [{ priority: 'asc' }],
        })
      : [];
    const sheetByMaterial = new Map<string, any>();
    for (const s of sheetSizes) {
      if (!sheetByMaterial.has(s.materialId)) sheetByMaterial.set(s.materialId, s);
    }

    const costPerM2 = (m: any): number => {
      const unitCost = Number(m.currentCost ?? m.defaultCost ?? 0);
      const sheet = sheetByMaterial.get(m.id);
      const w = sheet?.widthCm ? sheet.widthCm * 10 : m.defaultSheetWidth;
      const h = sheet?.heightCm ? sheet.heightCm * 10 : m.defaultSheetHeight;
      if (!w || !h) return unitCost; // fallback
      const areaM2 = (w * h) / 1_000_000;
      if (areaM2 <= 0) return unitCost;
      if (sheet?.costPerSheet) return sheet.costPerSheet / areaM2;
      return unitCost / areaM2;
    };

    // Group candidates by color group for fast per-row lookup.
    const candidatesByGroup = new Map<string, typeof candidateMaterials>();
    for (const c of candidateMaterials) {
      if (!c.colorVariantGroup) continue;
      const arr = candidatesByGroup.get(c.colorVariantGroup) || [];
      arr.push(c);
      candidatesByGroup.set(c.colorVariantGroup, arr);
    }

    const results: ThicknessSubResult[] = [];
    for (const row of checkable) {
      const reqMat = reqMap.get(row.materialId!);
      const outOfStock = (stockMap.get(row.materialId!) ?? 0) <= 0;
      const colorGroup = reqMat?.colorVariantGroup ?? null;
      const requestedThickness = row.thickness ?? reqMat?.thickness ?? 0;

      if (!outOfStock || !colorGroup || !requestedThickness) {
        results.push({
          bomPartId: row.bomPartId || '',
          partName: row.partName,
          requestedThickness,
          colorVariantGroup: colorGroup,
          outOfStock,
          suggestions: [],
        });
        continue;
      }

      // Only candidates with positive stock in the same color group.
      const pool = (candidatesByGroup.get(colorGroup) || []).filter(
        (c) => c.id !== row.materialId && (candidateStockMap.get(c.id) ?? 0) > 0 && c.thickness,
      );

      const suggestions: ThicknessSuggestion[] = [];
      const seen = new Set<string>();
      const COMBO_CAP = 200;

      // Single-layer candidates.
      for (const m of pool) {
        if (!m.thickness) continue;
        const delta = m.thickness - requestedThickness;
        if (Math.abs(delta) > tolerance) continue;
        const sig = `[${m.id}:${m.thickness}]`;
        if (seen.has(sig)) continue;
        seen.add(sig);
        suggestions.push({
          layers: [
            {
              materialId: m.id,
              materialCode: m.code,
              materialName: m.name,
              thickness: m.thickness,
            },
          ],
          totalThickness: m.thickness,
          deltaMm: delta,
          totalCostPerSquareMeter: Number(costPerM2(m).toFixed(4)),
          allLayersInStock: true,
        });
        if (suggestions.length >= COMBO_CAP) break;
      }

      // Multi-layer combinations with repetition.
      if (suggestions.length < COMBO_CAP && maxLayers >= 2 && pool.length) {
        const picks: Array<{ m: any; t: number }> = pool.map((m) => ({ m, t: m.thickness as number }));

        const enumerate = (
          current: Array<{ m: any; t: number }>,
          startIdx: number,
          remaining: number,
        ) => {
          if (suggestions.length >= COMBO_CAP) return;
          if (current.length >= 2) {
            const total = current.reduce((s, x) => s + x.t, 0);
            const delta = total - requestedThickness;
            if (Math.abs(delta) <= tolerance) {
              // Canonical sig: sort by materialId+thickness.
              const canon = [...current]
                .map((x) => `${x.m.id}:${x.t}`)
                .sort()
                .join('|');
              if (!seen.has(canon)) {
                seen.add(canon);
                suggestions.push({
                  layers: current.map((x) => ({
                    materialId: x.m.id,
                    materialCode: x.m.code,
                    materialName: x.m.name,
                    thickness: x.t,
                  })),
                  totalThickness: total,
                  deltaMm: delta,
                  totalCostPerSquareMeter: Number(
                    current.reduce((s, x) => s + costPerM2(x.m), 0).toFixed(4),
                  ),
                  allLayersInStock: current.every(
                    (x) => (candidateStockMap.get(x.m.id) ?? 0) > 0,
                  ),
                });
              }
            }
          }
          if (remaining <= 0) return;
          for (let i = startIdx; i < picks.length; i++) {
            // Allow repetition: do not advance startIdx past i.
            current.push(picks[i]);
            enumerate(current, i, remaining - 1);
            current.pop();
            if (suggestions.length >= COMBO_CAP) return;
          }
        };

        enumerate([], 0, maxLayers);
      }

      suggestions.sort((a, b) => {
        if (a.totalCostPerSquareMeter !== b.totalCostPerSquareMeter) {
          return a.totalCostPerSquareMeter - b.totalCostPerSquareMeter;
        }
        return Math.abs(a.deltaMm) - Math.abs(b.deltaMm);
      });

      results.push({
        bomPartId: row.bomPartId || '',
        partName: row.partName,
        requestedThickness,
        colorVariantGroup: colorGroup,
        outOfStock: true,
        suggestions,
      });
    }

    return results;
  }
}
