import api from './client';

export interface SalesInvoiceItem {
  id: string;
  description?: string;
  quantity: number;
  unitCost: number;
  sellingPrice: number;
  discountPct: number;
  lineTotal: number;
  lineCost: number;
}

export interface SalesInvoice {
  id: string;
  invoiceNo: string;
  orderId?: string;
  customerName?: string;
  invoiceDate: string;
  dueDate?: string;
  subtotal: number;
  taxRate: number;
  taxAmount: number;
  discountAmount: number;
  totalAmount: number;
  totalCost: number;
  actualMaterialCost?: number;
  grossProfit: number;
  status: string;
  items: SalesInvoiceItem[];
  order?: { orderNumber: string };
  createdAt: string;
}

export const financialsApi = {
  getInvoices: async () => {
    const res = await api.get('/financials/invoices');
    return res.data as SalesInvoice[];
  },
  getInvoice: async (id: string) => {
    const res = await api.get(`/financials/invoices/${id}`);
    return res.data as SalesInvoice;
  },
  createInvoice: async (data: any) => {
    const res = await api.post('/financials/invoices', data);
    return res.data as SalesInvoice;
  },
  postInvoice: async (id: string) => {
    const res = await api.post(`/financials/invoices/${id}/post`);
    return res.data as SalesInvoice;
  }
};
