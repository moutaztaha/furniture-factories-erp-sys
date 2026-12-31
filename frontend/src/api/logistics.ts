import api from './client';

export interface DeliveryNote {
  id: string;
  deliveryNumber: string;
  orderId?: string;
  customerName?: string;
  deliveryDate?: string;
  driverName?: string;
  vehicleInfo?: string;
  deliveryAddress?: string;
  contactPhone?: string;
  totalItems: number;
  notes?: string;
  status: string;
  order?: { orderNumber: string };
  createdAt: string;
}

export const logisticsApi = {
  getDeliveryNotes: async (status?: string) => {
    const res = await api.get('/logistics/delivery-notes', { params: { status } });
    return res.data as DeliveryNote[];
  },
  getStats: async () => {
    const res = await api.get('/logistics/delivery-notes/stats');
    return res.data;
  },
  createDeliveryNote: async (data: Partial<DeliveryNote>) => {
    const res = await api.post('/logistics/delivery-notes', data);
    return res.data as DeliveryNote;
  },
  updateStatus: async (id: string, status: string) => {
    const res = await api.put(`/logistics/delivery-notes/${id}/status`, { status });
    return res.data as DeliveryNote;
  },
  deleteDeliveryNote: async (id: string) => {
    const res = await api.delete(`/logistics/delivery-notes/${id}`);
    return res.data;
  }
};
