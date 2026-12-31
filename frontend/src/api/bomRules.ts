import api from './client';

export interface BomRulesSettings {
  id: string;
  tenantId: string;
  thicknessToleranceMm: number;
  maxLayers: number;
  trimAllowanceMm: number;
  defaultLaborRateCode?: string | null;
  autoReserveOnPost?: boolean;
  autoInvoiceOnPost?: boolean;
}

export interface BomPreviewRow {
  bomPartId?: string;
  partName: string;
  width: number;
  height: number;
  quantity: number;
  thickness?: number;
  materialId?: string;
  partType?: string;
  partCategory?: string;
  isAccessory?: boolean;
}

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

export type BomRuleType =
  | 'COST_MARKUP'
  | 'MATERIAL_SUBSTITUTE'
  | 'THICKNESS_SUBSTITUTE'
  | 'CONSTRAINT'
  | 'AUTO_INCLUDE'
  | 'QUANTITY_MULTIPLIER'
  | 'EDGE_BAND_AUTO'
  | 'GRAIN_OVERRIDE'
  | 'WASTE_FACTOR'
  | 'MIN_OFFCUT';

export interface BomRule {
  id: string;
  tenantId: string;
  name: string;
  type: BomRuleType;
  priority: number;
  conditionKey?: string;
  conditionOperator?: string;
  conditionValue?: string;
  action?: string;
  actionValue?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BomRuleResult {
  ruleId: string;
  ruleName: string;
  type: string;
  matched: boolean;
  applied?: boolean;
  severity?: 'INFO' | 'WARN' | 'BLOCK';
  message?: string;
}

export const bomRulesApi = {
  getSettings: () => api.get<BomRulesSettings>('/bom-rules/settings'),
  updateSettings: (
    payload: Partial<
      Pick<
        BomRulesSettings,
        'thicknessToleranceMm' | 'maxLayers' | 'trimAllowanceMm' | 'defaultLaborRateCode' | 'autoReserveOnPost' | 'autoInvoiceOnPost'
      >
    >
  ) => api.patch<BomRulesSettings>('/bom-rules/settings', payload),
  fitCheck: (rows: BomPreviewRow[]) => api.post<FitCheckResult[]>('/bom-rules/fit-check', { rows }),
  thicknessSubstitute: (rows: BomPreviewRow[]) => api.post<ThicknessSubResult[]>('/bom-rules/thickness-substitute', { rows }),
  listRules: (type?: string) => api.get<BomRule[]>('/bom-rules/rules', { params: type ? { type } : undefined }),
  createRule: (payload: Omit<BomRule, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>) => api.post<BomRule>('/bom-rules/rules', payload),
  updateRule: (id: string, payload: Omit<BomRule, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>) => api.patch<BomRule>(`/bom-rules/rules/${id}`, payload),
  deleteRule: (id: string) => api.delete(`/bom-rules/rules/${id}`),
  evaluateRules: (
    rows: BomPreviewRow[],
    context?: Record<string, any>,
    draftRule?: Omit<BomRule, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'>,
    draftRuleId?: string,
  ) => api.post<{ rows: any[]; results: BomRuleResult[] }>('/bom-rules/rules/evaluate', { rows, context, draftRule, draftRuleId }),
};
