/**
 * Shared types for the BOM-rules engine (Sheet Fit + Thickness Substitute).
 * No runtime dependencies — plain interfaces consumed by the two services
 * and by the PCO preview wiring.
 */

export interface FitSuggestion {
  materialId: string;
  sheetSizeId: string;
  sheetWidthMm: number;
  sheetHeightMm: number;
  costPerSheet: number | null;
  note?: string;
}

export interface FitCheckResult {
  bomPartId: string;
  partName: string;
  partWidthMm: number;
  partHeightMm: number;
  materialId: string;
  currentSheetSizeId?: string;
  fits: boolean;
  reason?: 'DOES_NOT_FIT';
  suggestions: FitSuggestion[];
  maxValidPartWidthMm?: number;
  maxValidPartHeightMm?: number;
}

export interface ThicknessLayer {
  materialId: string;
  materialCode: string;
  materialName: string;
  thickness: number;
}

export interface ThicknessSuggestion {
  layers: ThicknessLayer[];
  totalThickness: number;
  deltaMm: number; // signed: positive when thicker, negative when thinner
  totalCostPerSquareMeter: number;
  allLayersInStock: boolean;
}

export interface ThicknessSubResult {
  bomPartId: string;
  partName: string;
  requestedThickness: number;
  colorVariantGroup: string | null;
  outOfStock: boolean;
  suggestions: ThicknessSuggestion[];
}

/** Persisted per PCO item — one entry per BOM row that was substituted. */
export interface PcoSubstitutionRecord {
  bomPartId: string;
  reason: 'SHEET_FIT' | 'THICKNESS';
  originalMaterialId: string;
  originalSheetSizeId?: string;
  originalThickness?: number;
  chosenSheetSizeId?: string; // when reason === 'SHEET_FIT'
  chosenLayers?: Array<{ materialId: string; thickness: number }>; // when reason === 'THICKNESS'
  chosenByUserId: string;
  chosenAt: string;
  // Snapshot of what was shown at choice time
  deltaMm?: number;
  totalCostPerSquareMeter?: number;
  costPerSheet?: number;
}

/** The BOM row shape we consume from generatePreviewBom. Deliberately loose. */
export interface BomPreviewRow {
  bomPartId?: string;
  partName: string;
  width: number;
  height: number;
  quantity: number;
  thickness?: number;
  materialId?: string;
  material?: any;
  partType?: string;
  partCategory?: string;
  isAccessory?: boolean;
  edgeBandMaterialId?: string;
  [key: string]: any;
}

/** Helper filter — rows eligible for fit / thickness checks. */
export function isCheckableRow(row: BomPreviewRow): boolean {
  if (!row) return false;
  if (row.partType === 'METAL') return false;
  if (row.isAccessory) return false;
  if (!row.materialId) return false;
  if (!row.width || !row.height) return false;
  return row.width > 0 && row.height > 0;
}

/** Normalize part dimensions to (long, short) for fit comparison. */
export function normalizePartDims(width: number, height: number): { long: number; short: number } {
  return {
    long: Math.max(width, height),
    short: Math.min(width, height),
  };
}
