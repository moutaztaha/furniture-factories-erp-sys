import api from './client';

export const amendmentsApi = {
  list: (orderId: string) => api.get(`/orders/${orderId}/amendments`),
  getOne: (orderId: string, amendmentId: string) => api.get(`/orders/${orderId}/amendments/${amendmentId}`),
  create: (orderId: string, payload: { reason: string; itemChanges: any[]; autoApprove?: boolean }) =>
    api.post(`/orders/${orderId}/amendments`, payload),
  approve: (orderId: string, amendmentId: string) =>
    api.post(`/orders/${orderId}/amendments/${amendmentId}/approve`),
  reject: (orderId: string, amendmentId: string, reason?: string) =>
    api.post(`/orders/${orderId}/amendments/${amendmentId}/reject`, { reason }),
};
