import api from './client';

export interface Customer {
  id: string;
  name: string;
  contactPerson?: string;
  email?: string;
  phone?: string;
  address?: string;
  taxId?: string;
  paymentTerms?: string;
  creditLimit: number;
  currency?: string;
  notes?: string;
  isActive: boolean;
}

export interface QuotationItem {
  id: string;
  description: string;
  quantity: number;
  unitCost: number;
  sellingPrice: number;
  lineTotal: number;
  lineCost: number;
}

export interface Quotation {
  id: string;
  quoteNumber: string;
  customerName: string;
  customerId?: string;
  validUntil?: string;
  subtotal: number;
  taxRate: number;
  taxAmount: number;
  discountPct: number;
  discountAmount: number;
  totalAmount: number;
  totalCost: number;
  marginPct: number;
  status: string;
  notes?: string;
  convertedOrderId?: string;
  createdAt: string;
  items: QuotationItem[];
}

export const salesApi = {
  // Customers
  getCustomers: async (): Promise<Customer[]> => {
    const res = await api.get('/sales/customers');
    return res.data;
  },
  createCustomer: async (data: Partial<Customer>) => {
    const res = await api.post('/sales/customers', data);
    return res.data;
  },
  updateCustomer: async (id: string, data: Partial<Customer>) => {
    const res = await api.put(`/sales/customers/${id}`, data);
    return res.data;
  },
  deleteCustomer: async (id: string) => {
    const res = await api.delete(`/sales/customers/${id}`);
    return res.data;
  },
  
  // Quotations
  getQuotations: async (): Promise<Quotation[]> => {
    const res = await api.get('/sales/quotations');
    return res.data;
  },
  createQuotation: async (data: any) => {
    const res = await api.post('/sales/quotations', data);
    return res.data;
  },
  updateQuotationStatus: async (id: string, status: string) => {
    const res = await api.put(`/sales/quotations/${id}/status`, { status });
    return res.data;
  },
  convertToOrder: async (id: string) => {
    const res = await api.post(`/sales/quotations/${id}/convert`);
    return res.data;
  }
};
