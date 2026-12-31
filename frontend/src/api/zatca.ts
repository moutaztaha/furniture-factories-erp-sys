import api from './client';

export interface ZatcaConfig {
  id: string;
  tenantId: string;
  sellerName: string;
  sellerNameAr: string;
  vatNumber: string;
  crNumber: string;
  streetAddress?: string;
  buildingNumber?: string;
  city?: string;
  postalCode?: string;
  district?: string;
  countryCode: string;
  invoiceCounter: number;
}

export interface ZatcaInvoice {
  id: string;
  salesInvoiceId: string;
  uuid: string;
  invoiceHash: string;
  previousHash: string;
  qrCode: string;
  status: 'PENDING' | 'REPORTED' | 'CLEARED' | 'REJECTED';
  zatcaResponse?: any;
  submittedAt?: string;
  createdAt: string;
}

export const zatcaApi = {
  getConfig: async () => {
    const res = await api.get('/zatca/config');
    return res.data as ZatcaConfig | null;
  },
  saveConfig: async (data: Partial<ZatcaConfig>) => {
    const res = await api.put('/zatca/config', data);
    return res.data as ZatcaConfig;
  },
  generate: async (salesInvoiceId: string) => {
    const res = await api.post(`/zatca/generate/${salesInvoiceId}`);
    return res.data as ZatcaInvoice;
  },
  submit: async (zatcaInvoiceId: string) => {
    const res = await api.post(`/zatca/submit/${zatcaInvoiceId}`);
    return res.data as ZatcaInvoice;
  },
  findAll: async (status?: string) => {
    const params: any = {};
    if (status) params.status = status;
    const res = await api.get('/zatca/invoices', { params });
    return res.data as ZatcaInvoice[];
  },
  findOne: async (id: string) => {
    const res = await api.get(`/zatca/invoices/${id}`);
    return res.data as ZatcaInvoice;
  },
};
