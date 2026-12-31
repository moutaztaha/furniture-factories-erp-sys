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
  deltaMm: number;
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

export interface SubstitutionChoice {
  bomPartId: string;
  reason: 'SHEET_FIT' | 'THICKNESS';
  chosenSheetSizeId?: string;
  chosenLayers?: Array<{ materialId: string; thickness: number }>;
  deltaMm?: number;
  totalCostPerSquareMeter?: number;
  costPerSheet?: number;
}
