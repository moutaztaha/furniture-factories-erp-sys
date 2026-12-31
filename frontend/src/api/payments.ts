import api from './client';

export interface PaymentAllocation {
  id: string;
  paymentId: string;
  docType: string;
  docId: string;
  amount: number;
}

export interface Payment {
  id: string;
  paymentNumber: string;
  direction: 'RECEIPT' | 'PAYMENT';
  paymentDate: string;
  method: string;
  cashAccountId?: string;
  bankReference?: string;
  partyType: string;
  partyId: string;
  partyName: string;
  amount: number;
  currency: string;
  notes?: string;
  journalEntryId?: string;
  status: 'POSTED' | 'VOID';
  createdAt: string;
  allocations: PaymentAllocation[];
}

export interface AgingRow {
  partyId: string;
  partyName: string;
  current: number;
  days30: number;
  days60: number;
  days90: number;
  daysOver90: number;
  total: number;
}

export interface AgingReport {
  asOf: string;
  rows: AgingRow[];
  totals: {
    current: number;
    days30: number;
    days60: number;
    days90: number;
    daysOver90: number;
    total: number;
  };
}

export interface CreatePaymentData {
  direction?: string;
  paymentDate?: string;
  method: string;
  cashAccountId?: string;
  bankReference?: string;
  partyType?: string;
  partyId: string;
  partyName: string;
  amount: number;
  notes?: string;
  allocations?: { docType: string; docId: string; amount: number }[];
}

export interface QuickReceiptData {
  supplierName?: string;
  supplierId?: string;
  paymentMethod: 'CASH' | 'BANK' | 'CREDIT';
  cashAccountId?: string;
  items: Array<{ materialId: string; quantity: number; unitPrice: number }>;
  notes?: string;
}

export interface SupplierStatementPO {
  id: string;
  orderNumber: string;
  date: string;
  total: number;
  amountPaid: number;
  balanceDue: number;
}

export interface SupplierStatementPayment {
  id: string;
  paymentNumber: string;
  date: string;
  amount: number;
  method: string;
}

export interface SupplierStatement {
  supplierId: string;
  totalPurchases: number;
  totalPayments: number;
  balance: number;
  purchaseOrders: SupplierStatementPO[];
  payments: SupplierStatementPayment[];
}

export const paymentsApi = {
  // Receipts (from customers)
  createReceipt: async (data: CreatePaymentData) => {
    const res = await api.post('/payments/receipts', data);
    return res.data as Payment;
  },

  // Vendor payments (to suppliers)
  createVendorPayment: async (data: CreatePaymentData) => {
    const res = await api.post('/payments/vendor', data);
    return res.data as Payment;
  },

  // List
  findAll: async (direction?: string, partyId?: string) => {
    const params: any = {};
    if (direction) params.direction = direction;
    if (partyId) params.partyId = partyId;
    const res = await api.get('/payments', { params });
    return res.data as Payment[];
  },

  // Detail
  findOne: async (id: string) => {
    const res = await api.get(`/payments/${id}`);
    return res.data as Payment;
  },

  // Void
  voidPayment: async (id: string) => {
    const res = await api.post(`/payments/${id}/void`);
    return res.data;
  },

  // AR Aging
  arAging: async (asOf?: string) => {
    const params: any = {};
    if (asOf) params.asOf = asOf;
    const res = await api.get('/payments/ar-aging', { params });
    return res.data as AgingReport;
  },

  // AP Aging
  apAging: async (asOf?: string) => {
    const params: any = {};
    if (asOf) params.asOf = asOf;
    const res = await api.get('/payments/ap-aging', { params });
    return res.data as AgingReport;
  },

  // Quick Receipt (create PO + receive + optional payment in one step)
  quickReceipt: async (data: QuickReceiptData) => {
    const res = await api.post('/purchase-orders/quick-receipt', data);
    return res.data;
  },

  // Supplier Statement
  supplierStatement: async (supplierId: string) => {
    const res = await api.get(`/payments/supplier-statement/${supplierId}`);
    return res.data as SupplierStatement;
  },
};
