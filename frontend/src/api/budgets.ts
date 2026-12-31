import api from './client';

export interface BudgetLine {
  id: string;
  budgetId: string;
  accountId: string;
  costCentreId?: string | null;
  month: number;
  amount: number;
}

export interface Budget {
  id: string;
  tenantId: string;
  name: string;
  fiscalYear: number;
  status: string;
  createdAt: string;
  updatedAt: string;
  lines: BudgetLine[];
}

export interface BudgetVsActualLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  month: number;
  budgeted: number;
  actual: number;
  variance: number;
  percentUsed: number;
}

export interface BudgetVsActual {
  budget: { id: string; name: string; fiscalYear: number; status: string };
  lines: BudgetVsActualLine[];
  totals: { budgeted: number; actual: number; variance: number; percentUsed: number };
}

export const budgetsApi = {
  findAll: async () => {
    const res = await api.get('/budgets');
    return res.data as Budget[];
  },
  findOne: async (id: string) => {
    const res = await api.get(`/budgets/${id}`);
    return res.data as Budget;
  },
  create: async (data: { name: string; fiscalYear: number; lines: Array<{ accountId: string; costCentreId?: string; month: number; amount: number }> }) => {
    const res = await api.post('/budgets', data);
    return res.data as Budget;
  },
  update: async (id: string, data: any) => {
    const res = await api.put(`/budgets/${id}`, data);
    return res.data as Budget;
  },
  approve: async (id: string) => {
    const res = await api.post(`/budgets/${id}/approve`);
    return res.data as Budget;
  },
  vsActual: async (id: string) => {
    const res = await api.get(`/budgets/${id}/vs-actual`);
    return res.data as BudgetVsActual;
  },
};
