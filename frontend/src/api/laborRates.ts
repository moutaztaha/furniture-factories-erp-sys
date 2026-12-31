import api from './client';

export interface LaborRate {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  costPerHour: number;
  isActive: boolean;
}

export const laborRatesApi = {
  list: () => api.get<LaborRate[]>('/labor-rates'),
  create: (payload: { code: string; name: string; costPerHour: number; isActive?: boolean }) =>
    api.post<LaborRate>('/labor-rates', payload),
  update: (id: string, payload: Partial<{ code: string; name: string; costPerHour: number; isActive: boolean }>) =>
    api.patch<LaborRate>(`/labor-rates/${id}`, payload),
  remove: (id: string) => api.delete(`/labor-rates/${id}`),
};
