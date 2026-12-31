import api from './client';

// ─── Interfaces ─────────────────────────────────────────────────────

export interface ExpenseCategory {
  id: string;
  tenantId: string;
  name: string;
  nameAr?: string;
  glAccountId: string;
  vatDefault?: number;
  approvalThreshold?: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CashAccount {
  id: string;
  tenantId: string;
  name: string;
  type: 'CASH' | 'BANK';
  glAccountId: string;
  openingBalance: number;
  currentBalance: number;
  isActive: boolean;
  custodianId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CashTransfer {
  id: string;
  transferNumber: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  transferDate: string;
  notes?: string;
  journalEntryId?: string;
  createdById: string;
  createdAt: string;
}

export interface Expense {
  id: string;
  tenantId: string;
  expenseNumber: string;
  expenseDate: string;
  categoryId: string;
  description: string;
  vendorName?: string;
  paymentMethod: 'CASH' | 'BANK' | 'CREDIT';
  cashAccountId?: string;
  creditorName?: string;
  amount: number;
  vatRate: number;
  vatAmount: number;
  totalAmount: number;
  currency: string;
  costCentreId?: string;
  receiptPath?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'POSTED';
  approvalRequired: boolean;
  approvedById?: string;
  approvedAt?: string;
  rejectedReason?: string;
  journalEntryId?: string;
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

export interface StatementEntry {
  date: string;
  type: 'EXPENSE' | 'TRANSFER_OUT' | 'TRANSFER_IN';
  reference: string;
  description: string;
  debit: number;
  credit: number;
}

export interface CashStatement {
  account: CashAccount;
  entries: StatementEntry[];
}

// ─── DTOs ───────────────────────────────────────────────────────────

export interface CreateExpenseData {
  expenseDate?: string;
  categoryId: string;
  description: string;
  vendorName?: string;
  paymentMethod: string;
  cashAccountId?: string;
  creditorName?: string;
  amount: number;
  vatRate?: number;
  costCentreId?: string;
  receiptPath?: string;
}

export interface CreateCashAccountData {
  name: string;
  type: 'CASH' | 'BANK';
  glAccountId: string;
  openingBalance?: number;
  custodianId?: string;
}

export interface CreateCashTransferData {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  transferDate?: string;
  notes?: string;
}

export interface CreateExpenseCategoryData {
  name: string;
  nameAr?: string;
  glAccountId: string;
  vatDefault?: number;
  approvalThreshold?: number;
}

export interface UpdateExpenseCategoryData {
  name?: string;
  nameAr?: string;
  glAccountId?: string;
  vatDefault?: number;
  approvalThreshold?: number;
  isActive?: boolean;
}

// ─── API ────────────────────────────────────────────────────────────

export const expensesApi = {
  // Expenses
  create: async (data: CreateExpenseData) => {
    const res = await api.post('/expenses', data);
    return res.data as Expense;
  },
  findAll: async (status?: string) => {
    const params: any = {};
    if (status) params.status = status;
    const res = await api.get('/expenses', { params });
    return res.data as Expense[];
  },
  findOne: async (id: string) => {
    const res = await api.get(`/expenses/${id}`);
    return res.data as Expense;
  },
  approve: async (id: string) => {
    const res = await api.post(`/expenses/${id}/approve`);
    return res.data as Expense;
  },
  reject: async (id: string, reason: string) => {
    const res = await api.post(`/expenses/${id}/reject`, { reason });
    return res.data as Expense;
  },

  // Cash Accounts
  getCashAccounts: async () => {
    const res = await api.get('/cash-accounts');
    return res.data as CashAccount[];
  },
  createCashAccount: async (data: CreateCashAccountData) => {
    const res = await api.post('/cash-accounts', data);
    return res.data as CashAccount;
  },
  createTransfer: async (data: CreateCashTransferData) => {
    const res = await api.post('/cash-accounts/transfer', data);
    return res.data as CashTransfer;
  },
  getStatement: async (accountId: string, from?: string, to?: string) => {
    const params: any = {};
    if (from) params.from = from;
    if (to) params.to = to;
    const res = await api.get(`/cash-accounts/${accountId}/statement`, { params });
    return res.data as CashStatement;
  },

  // Expense Categories
  getCategories: async () => {
    const res = await api.get('/expense-categories');
    return res.data as ExpenseCategory[];
  },
  createCategory: async (data: CreateExpenseCategoryData) => {
    const res = await api.post('/expense-categories', data);
    return res.data as ExpenseCategory;
  },
  updateCategory: async (id: string, data: UpdateExpenseCategoryData) => {
    const res = await api.put(`/expense-categories/${id}`, data);
    return res.data as ExpenseCategory;
  },
  deleteCategory: async (id: string) => {
    const res = await api.delete(`/expense-categories/${id}`);
    return res.data;
  },
  seedCategories: async () => {
    const res = await api.post('/expense-categories/seed');
    return res.data as ExpenseCategory[];
  },
};
