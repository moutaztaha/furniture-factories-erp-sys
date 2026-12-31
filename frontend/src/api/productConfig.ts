import api from './client';

export const productConfigApi = {
  listModels: () => api.get('/models'),
  createModel: (payload: any) => api.post('/models', payload),
  updateModel: (id: string, payload: any) => api.patch(`/models/${id}`, payload),
  deleteModel: (id: string) => api.delete(`/models/${id}`),
  duplicateModel: (id: string, payload: any) => api.post(`/models/${id}/duplicate`, payload),
  getModelConfig: (id: string) => api.get(`/models/${id}/config`),
  getConfigurationSummary: (payload: any) => api.post('/models/configuration-summary', payload),
  listGroups: (modelId?: string) => api.get('/configuration-groups', { params: { modelId } }),
  createGroup: (payload: any) => api.post('/configuration-groups', payload),
  updateGroup: (id: string, payload: any) => api.patch(`/configuration-groups/${id}`, payload),
  deleteGroup: (id: string) => api.delete(`/configuration-groups/${id}`),
  reorderGroups: (modelId: string, groupIds: string[]) => api.post(`/models/${modelId}/groups/reorder`, { groupIds }),
  listOptions: (groupId?: string) => api.get('/configuration-options', { params: { groupId } }),
  createOption: (payload: any) => api.post('/configuration-options', payload),
  updateOption: (id: string, payload: any) => api.patch(`/configuration-options/${id}`, payload),
  deleteOption: (id: string) => api.delete(`/configuration-options/${id}`),
  listRules: (modelId?: string) => api.get('/model-rules', { params: { modelId } }),
  createRule: (payload: any) => api.post('/model-rules', payload),
  deleteRule: (id: string) => api.delete(`/model-rules/${id}`),
  listConfiguredItems: (orderId?: string) => api.get('/configured-items', { params: { orderId } }),
  createConfiguredItem: (payload: any) => api.post('/configured-items', payload),
  getMetalParts: (modelId: string) => api.get(`/models/${modelId}/metal-parts`),
  getSalesConfig: (modelId: string) => api.get(`/models/${modelId}/sales-config`),
  uploadModelImage: (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post(`/models/${id}/images`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  deleteModelImage: (id: string, index: number) => api.delete(`/models/${id}/images/${index}`),
};
