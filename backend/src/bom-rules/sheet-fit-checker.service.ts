import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  BomPreviewRow,
  FitCheckResult,
  FitSuggestion,
  isCheckableRow,
  normalizePartDims,
} from './bom-rules.types';

/**
 * Decides whether each BOM row's calculated part dimensions fit on the chosen
 * material sheet size. When it doesn't fit, lists larger sheets on the same
 * material (same thickness + same color by definition) or returns the maximum
 * valid part dimensions so the sales rep can reduce the cabinet size.
 */
@Injectable()
export class SheetFitCheckerService {
  constructor(private readonly prisma: PrismaService) {}

  async check(
    tenantId: string,
    rows: BomPreviewRow[],
    settings: { trimAllowanceMm: number },
  ): Promise<FitCheckResult[]> {
    const trim = settings.trimAllowanceMm ?? 10;
    const checkable = rows.filter(isCheckableRow);
    if (!checkable.length) return [];

    const materialIds = Array.from(new Set(checkable.map((r) => r.materialId!).filter(Boolean)));

    const sheetSizes = await this.prisma.materialSheetSize.findMany({
      where: { tenantId, materialId: { in: materialIds } },
      orderBy: [{ priority: 'asc' }, { widthCm: 'asc' }],
    });
    const sheetsByMaterial = new Map<string, typeof sheetSizes>();
    for (const s of sheetSizes) {
      const arr = sheetsByMaterial.get(s.materialId) || [];
      arr.push(s);
      sheetsByMaterial.set(s.materialId, arr);
    }

    const materials = await this.prisma.material.findMany({
      where: { tenantId, id: { in: materialIds } },
      select: { id: true, defaultSheetWidth: true, defaultSheetHeight: true },
    });
    const materialMap = new Map(materials.map((m) => [m.id, m]));

    const results: FitCheckResult[] = [];

    for (const row of checkable) {
      const sheets = sheetsByMaterial.get(row.materialId!) || [];
      const material = materialMap.get(row.materialId!);

      // The "current" sheet is the first by priority (matches cost preview logic).
      const currentSheet = sheets[0];

      // Build a list of candidate sheets in mm dims; include the default ones
      // from Material when no MaterialSheetSize rows exist (fallback).
      const candidates: Array<{ id: string | null; wMm: number; hMm: number; cost: number | null }> = [];
      if (sheets.length) {
        for (const s of sheets) {
          candidates.push({
            id: s.id,
            wMm: s.widthCm * 10,
            hMm: s.heightCm * 10,
            cost: s.costPerSheet ?? null,
          });
        }
      } else if (material?.defaultSheetWidth && material?.defaultSheetHeight) {
        candidates.push({
          id: null,
          wMm: material.defaultSheetWidth,
          hMm: material.defaultSheetHeight,
          cost: null,
        });
      }

      // If we have no sheet info at all, we can't evaluate — mark as fits:true
      // to avoid blocking the flow on materials without sheet data.
      if (!candidates.length) {
        results.push({
          bomPartId: row.bomPartId || '',
          partName: row.partName,
          partWidthMm: row.width,
          partHeightMm: row.height,
          materialId: row.materialId!,
          currentSheetSizeId: undefined,
          fits: true,
          suggestions: [],
        });
        continue;
      }

      const { long: longPart, short: shortPart } = normalizePartDims(row.width, row.height);

      const fitsOn = (c: { wMm: number; hMm: number }): boolean => {
        const longSheet = Math.max(c.wMm, c.hMm) - trim;
        const shortSheet = Math.min(c.wMm, c.hMm) - trim;
        return longPart <= longSheet && shortPart <= shortSheet;
      };

      // Fit on the current (chosen) sheet?
      const currentCandidate = currentSheet
        ? candidates.find((c) => c.id === currentSheet.id)
        : candidates[0];
      const fitsCurrent = currentCandidate ? fitsOn(currentCandidate) : false;

      if (fitsCurrent) {
        results.push({
          bomPartId: row.bomPartId || '',
          partName: row.partName,
          partWidthMm: row.width,
          partHeightMm: row.height,
          materialId: row.materialId!,
          currentSheetSizeId: currentSheet?.id,
          fits: true,
          suggestions: [],
        });
        continue;
      }

      // Build FitSuggestions from other sheets that do fit, sorted cheapest first.
      const suggestions: FitSuggestion[] = candidates
        .filter((c) => c.id && c.id !== currentSheet?.id && fitsOn(c))
        .sort((a, b) => {
          if (a.cost == null && b.cost == null) return 0;
          if (a.cost == null) return 1;
          if (b.cost == null) return -1;
          return a.cost - b.cost;
        })
        .map((c) => ({
          materialId: row.materialId!,
          sheetSizeId: c.id!,
          sheetWidthMm: c.wMm,
          sheetHeightMm: c.hMm,
          costPerSheet: c.cost,
          note: 'Same thickness, same color',
        }));

      const result: FitCheckResult = {
        bomPartId: row.bomPartId || '',
        partName: row.partName,
        partWidthMm: row.width,
        partHeightMm: row.height,
        materialId: row.materialId!,
        currentSheetSizeId: currentSheet?.id,
        fits: false,
        reason: 'DOES_NOT_FIT',
        suggestions,
      };

      if (!suggestions.length) {
        // Return the largest achievable part dims from the biggest sheet in the
        // catalog for this material, minus trim.
        const largest = candidates
          .slice()
          .sort((a, b) => Math.max(b.wMm, b.hMm) - Math.max(a.wMm, a.hMm))[0];
        if (largest) {
          result.maxValidPartWidthMm = Math.max(0, Math.max(largest.wMm, largest.hMm) - trim);
          result.maxValidPartHeightMm = Math.max(0, Math.min(largest.wMm, largest.hMm) - trim);
        }
      }

      results.push(result);
    }

    return results;
  }
}
