import api from './client';

export const precalculatedOrdersApi = {
  list: (params?: Record<string, string>) => api.get('/precalculated-orders', { params }),
  create: (payload: any) => api.post('/precalculated-orders', payload),
  get: (id: string) => api.get(`/precalculated-orders/${id}`),
  update: (id: string, payload: any) => api.patch(`/precalculated-orders/${id}`, payload),
  remove: (id: string) => api.delete(`/precalculated-orders/${id}`),
  previewCost: (payload: any) => api.post('/precalculated-orders/preview-cost', payload),
  addItem: (id: string, payload: any) => api.post(`/precalculated-orders/${id}/items`, payload),
  removeItem: (id: string, itemId: string) => api.delete(`/precalculated-orders/${id}/items/${itemId}`),
  updateItem: (id: string, itemId: string, payload: any) => api.patch(`/precalculated-orders/${id}/items/${itemId}`, payload),
  post: (id: string) => api.post(`/precalculated-orders/${id}/post`),
  preflight: (id: string) => api.get<{ status: 'OK' | 'SHORTAGE'; shortages: Array<{ materialId: string; material?: any; required: number; available: number; shortage: number }> }>(`/precalculated-orders/${id}/preflight`),
  calculateExactSheetCost: (payload: any) => api.post('/precalculated-orders/exact-sheet-cost', payload),
  getNestingStatus: (orderId: string, itemId: string) =>
    api.get<{
      status: 'PENDING' | 'FRESH' | 'STALE';
      hash: string | null;
      expectedHash?: string;
      computedAt: string | null;
      result: any | null;
      poolStale?: boolean;
      poolSignature?: string | null;
      expectedPoolSignature?: string | null;
    }>(`/precalculated-orders/${orderId}/nesting-status`, { params: { itemId } }),
  previewNestingForOrder: (orderId: string) =>
    api.post<{
      layouts: any[];
      materialPools: any[];
      summary: { totalSheets: number; totalParts: number; totalCost: number; avgWastePct: number };
    }>(`/precalculated-orders/${orderId}/preview-nesting`),
  pinNesting: (orderId: string, itemId?: string) =>
    api.post<{ updatedItemIds: string[] }>(
      `/precalculated-orders/${orderId}/pin-nesting`,
      undefined,
      itemId ? { params: { itemId } } : undefined,
    ),
  downloadQuotePdf: (orderId: string) =>
    api.get(`/precalculated-orders/${orderId}/quote-pdf`, { responseType: 'arraybuffer' }),
};
