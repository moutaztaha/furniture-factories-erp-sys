import api from './client';

export const polyboardImportApi = {
  upload: (file: File, dxfZip?: File | null) => {
    const fd = new FormData();
    fd.append('file', file);
    if (dxfZip) fd.append('dxfZip', dxfZip);
    return api.post('/imports/polyboard', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  list: () => api.get('/imports/polyboard'),
  getPreview: (id: string) => api.get(`/imports/polyboard/${id}`),
  commit: (id: string, payload: any) => api.post(`/imports/polyboard/${id}/commit`, payload),
  listAliases: () => api.get('/imports/polyboard/aliases'),
  saveAlias: (payload: { alias: string; materialId: string }) =>
    api.post('/imports/polyboard/aliases', payload),
};
