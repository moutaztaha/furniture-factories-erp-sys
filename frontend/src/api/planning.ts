import api from './client';

export const planningApi = {
  // BOM Templates
  listBomTemplates: (modelId?: string) => api.get('/bom/templates', { params: { modelId } }),
  createBomTemplate: (payload: any) => api.post('/bom/templates', payload),
  importTemplateExcel: (file: File, modelId: string, templateName?: string) => {
    const form = new FormData();
    form.append('file', file);
    form.append('modelId', modelId);
    if (templateName) form.append('templateName', templateName);
    return api.post('/bom/templates/import-excel', form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  updateBomTemplate: (id: string, payload: any) => api.patch(`/bom/templates/${id}`, payload),
  duplicateBomTemplate: (id: string) => api.post(`/bom/templates/${id}/duplicate`),
  deleteBomTemplate: (id: string) => api.delete(`/bom/templates/${id}`),
  setTemplateReferenceDims: (id: string, dims: Record<string, number>) =>
    api.post(`/bom/templates/${id}/reference-dims`, { dims }),
  addTemplateSample: (id: string, payload: { dims: Record<string, number>; partObservations?: Record<string, { observedWidth: number; observedHeight: number; observedQty?: number }>; source?: string }) =>
    api.post(`/bom/templates/${id}/samples`, payload),
  inferTemplateRows: (id: string, payload: { rows: any[]; dims?: Record<string, number> }) =>
    api.post(`/bom/templates/${id}/infer`, payload),
  inferPartFromObserved: (partId: string, payload: { observedWidth: number; observedHeight: number; observedQty?: number; dims?: Record<string, number>; persist?: boolean }) =>
    api.post(`/bom/parts/${partId}/from-observed`, payload),
  addBomPart: (payload: any) => api.post('/bom/parts', payload),
  updateBomPart: (id: string, payload: any) => api.patch(`/bom/parts/${id}`, payload),
  deleteBomPart: (id: string) => api.delete(`/bom/parts/${id}`),
  addBomAccessory: (payload: any) => api.post('/bom/accessories', payload),
  updateBomAccessory: (id: string, payload: any) => api.patch(`/bom/accessories/${id}`, payload),
  deleteBomAccessory: (id: string) => api.delete(`/bom/accessories/${id}`),
  generateBom: (configuredItemId: string) => api.post(`/bom/generate/${configuredItemId}`),
  getBom: (configuredItemId: string) => api.get(`/bom/${configuredItemId}`),
  getCostReport: (orderId: string) => api.get(`/bom/cost-report/${orderId}`),
  getEdgeBandPlan: (orderId: string) => api.get(`/bom/edge-band-plan/${orderId}`),
  previewBomTemplate: (templateId: string, dims: { W: number; H: number; D: number }) =>
    api.post(`/bom/templates/${templateId}/preview`, dims),
  validateBomTemplate: (templateId: string) =>
    api.post<{ ok: boolean; errors: Array<{ partId?: string; accessoryId?: string; partName: string; field: string; formula: string; message: string }> }>(
      `/bom/templates/${templateId}/validate`,
    ),
  compareCosts: (orderIds: string[]) => api.post('/bom/cost-comparison', { orderIds }),

  // Construction Methods & Formula Presets
  listConstructionMethods: () => api.get('/bom/construction-methods/list'),
  createConstructionMethod: (payload: any) => api.post('/bom/construction-methods', payload),
  updateConstructionMethod: (id: string, payload: any) => api.patch(`/bom/construction-methods/${id}`, payload),
  deleteConstructionMethod: (id: string) => api.delete(`/bom/construction-methods/${id}`),
  listFormulaPresets: (methodId?: string) => api.get('/bom/formula-presets/list', { params: { constructionMethodId: methodId } }),
  createFormulaPreset: (payload: any) => api.post('/bom/formula-presets', payload),
  updateFormulaPreset: (id: string, payload: any) => api.patch(`/bom/formula-presets/${id}`, payload),
  deleteFormulaPreset: (id: string) => api.delete(`/bom/formula-presets/${id}`),

  // Materials
  listMaterials: (params?: any) => api.get('/materials', { params }),
  createMaterial: (payload: any) => api.post('/materials', payload),
  updateMaterial: (id: string, payload: any) => api.patch(`/materials/${id}`, payload),
  deleteMaterial: (id: string) => api.delete(`/materials/${id}`),

  // Material Sheet Sizes
  listSheetSizes: (materialId: string) => api.get(`/materials/${materialId}/sheet-sizes`),
  upsertSheetSize: (materialId: string, payload: any) => api.post(`/materials/${materialId}/sheet-sizes`, payload),
  listSheetReservations: () => api.get('/materials/sheet-reservations'),
  deleteSheetSize: (materialId: string, sizeId: string) => api.delete(`/materials/${materialId}/sheet-sizes/${sizeId}`),
  checkSheetAvailability: (orderId: string) => api.get(`/availability-control/sheet-check/${orderId}`),

  // Stock
  listStockLevels: () => api.get('/stock-levels'),
  upsertStockLevel: (payload: any) => api.post('/stock-levels', payload),
  listStockMovements: () => api.get('/stock-movements'),
  createStockMovement: (payload: any) => api.post('/stock-movements', payload),

  // Suppliers
  listSuppliers: () => api.get('/suppliers'),
  createSupplier: (payload: any) => api.post('/suppliers', payload),
  updateSupplier: (id: string, payload: any) => api.patch(`/suppliers/${id}`, payload),
  deleteSupplier: (id: string) => api.delete(`/suppliers/${id}`),

  // Purchase Orders
  listPurchaseOrders: () => api.get('/purchase-orders'),
  createPurchaseOrder: (payload: any) => api.post('/purchase-orders', payload),
  updatePurchaseOrderStatus: (id: string, status: string) => api.patch(`/purchase-orders/${id}/status`, { status }),

  // Availability & Material Requirements
  listMaterialRequirements: () => api.get('/availability-control/material-requirements'),
  calculateMaterialRequirements: (configuredItemId: string) => api.post(`/availability-control/material-requirements/${configuredItemId}`),
  checkAvailability: (orderId: string) => api.get(`/availability-control/check/${orderId}`),
  suggestSubstitutions: (orderId: string) => api.get(`/availability-control/substitutions/${orderId}`),

  // Cutting
  generateCutting: (orderId: string, machineId?: string) =>
    api.post(`/cutting/generate/${orderId}`, undefined, machineId ? { params: { machineId } } : undefined),
  batchOptimize: (selections: any[], machineId?: string) =>
    api.post('/cutting/batch-optimize', { selections, machineId }),
  dryRunCutting: (bomRows: any[], machineId?: string) => api.post('/cutting/dry-run', { bomRows, machineId }),
  getCuttingBatch: (batchId: string) => api.get(`/cutting/batches/${batchId}`),
  listCuttingBatches: () => api.get('/cutting/batches'),
  gabbianiCsvUrl: (batchId: string) => `/api/v1/cutting/export/gabbiani/${batchId}`,
  labelsUrl: (batchId: string) => `/api/v1/cutting/export/labels/${batchId}`,
  listMachines: () => api.get('/machines'),

  // Generic Requisitions
  listRequisitions: () => api.get('/requisitions'),
  createRequisition: (payload: any) => api.post('/requisitions', payload),
  submitRequisition: (id: string) => api.post(`/requisitions/${id}/submit`),
  approveRequisition: (id: string, payload: any) => api.post(`/requisitions/${id}/approve`, payload),
  issueRequisition: (id: string, payload: any) => api.post(`/requisitions/${id}/issue`, payload),

  // Material Requisitions (Production)
  listMaterialRequisitions: (orderId?: string) => api.get('/material-requisitions', { params: { orderId } }),
  createMaterialRequisition: (payload: any) => api.post('/material-requisitions', payload),
  submitMaterialRequisition: (id: string) => api.post(`/material-requisitions/${id}/submit`),
  approveMaterialRequisition: (id: string, payload: any) => api.post(`/material-requisitions/${id}/approve`, payload),
  issueMaterialRequisition: (id: string, payload: any) => api.post(`/material-requisitions/${id}/issue`, payload),
  getActualCost: (orderId: string) => api.get(`/material-requisitions/actual-cost/${orderId}`),
  listCategories: () => api.get('/materials/categories'),
  
  // Locations
  listLocations: () => api.get('/stock-locations'),
  createLocation: (payload: any) => api.post('/stock-locations', payload),
  updateLocation: (id: string, payload: any) => api.patch(`/stock-locations/${id}`, payload),
  deleteLocation: (id: string) => api.delete(`/stock-locations/${id}`),
};
