import api from './client';

export interface AccountingAccount {
  id: string;
  code: string;
  name: string;
  type: string;
  isActive: boolean;
}

export interface JournalLine {
  id: string;
  accountId: string;
  debit: number;
  credit: number;
  description?: string;
  account?: AccountingAccount;
}

export interface JournalEntry {
  id: string;
  reference?: string;
  description?: string;
  sourceType: string;
  postingDate: string;
  status: string;
  lines: JournalLine[];
}

export interface GlSettings {
  id: string;
  tenantId: string;
  wipMode: 'WIP' | 'DIRECT_COGS';
  defaultVatRate: number;
  expenseApprovalThreshold: number;
  arAccountCode?: string | null;
  apAccountCode?: string | null;
  cashAccountCode?: string | null;
  bankAccountCode?: string | null;
  inventoryAccountCode?: string | null;
  wipAccountCode?: string | null;
  cogsAccountCode?: string | null;
  salesRevenueCode?: string | null;
  outputVatCode?: string | null;
  inputVatCode?: string | null;
  inventoryVarianceCode?: string | null;
  openingBalanceEquityCode?: string | null;
}

export interface TrialBalanceRow {
  accountCode: string;
  accountName: string;
  type: string;
  debit: number;
  credit: number;
  balance: number;
}

export interface TrialBalance {
  from: string;
  to: string;
  rows: TrialBalanceRow[];
  totals: { debit: number; credit: number; balanced: boolean };
}

export interface ProfitLoss {
  from: string;
  to: string;
  revenue: { rows: TrialBalanceRow[]; total: number };
  expenses: { rows: TrialBalanceRow[]; total: number };
  netIncome: number;
}

export interface BalanceSheet {
  asOf: string;
  assets: { rows: TrialBalanceRow[]; total: number };
  liabilities: { rows: TrialBalanceRow[]; total: number };
  equity: { rows: TrialBalanceRow[]; total: number };
  check: { assetsEqualsLiabEquity: boolean; difference: number };
}

export interface AccountingPeriod {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: 'OPEN' | 'CLOSED';
}

export const accountingApi = {
  getAccounts: async () => {
    const res = await api.get('/accounting/accounts');
    return res.data as AccountingAccount[];
  },
  createAccount: async (data: any) => {
    const res = await api.post('/accounting/accounts', data);
    return res.data as AccountingAccount;
  },
  updateAccount: async (id: string, data: any) => {
    const res = await api.put(`/accounting/accounts/${id}`, data);
    return res.data as AccountingAccount;
  },
  getJournalEntries: async () => {
    const res = await api.get('/accounting/journal-entries');
    return res.data as JournalEntry[];
  },
  createJournalEntry: async (data: any) => {
    const res = await api.post('/accounting/journal-entries', data);
    return res.data as JournalEntry;
  },

  // GL settings
  getGlSettings: async () => {
    const res = await api.get('/accounting/gl-settings');
    return res.data as GlSettings;
  },
  updateGlSettings: async (data: Partial<GlSettings>) => {
    const res = await api.patch('/accounting/gl-settings', data);
    return res.data as GlSettings;
  },

  // COA seed
  seedCoa: async () => {
    const res = await api.post('/accounting/seed-coa');
    return res.data as { created: number; skipped: number };
  },

  // Reports
  trialBalance: async (from: string, to: string) => {
    const res = await api.get('/accounting/reports/trial-balance', { params: { from, to } });
    return res.data as TrialBalance;
  },
  profitLoss: async (from: string, to: string) => {
    const res = await api.get('/accounting/reports/profit-loss', { params: { from, to } });
    return res.data as ProfitLoss;
  },
  balanceSheet: async (asOf: string) => {
    const res = await api.get('/accounting/reports/balance-sheet', { params: { asOf } });
    return res.data as BalanceSheet;
  },

  // Periods
  listPeriods: async () => {
    const res = await api.get('/accounting/periods');
    return res.data as AccountingPeriod[];
  },
  createPeriod: async (data: { name: string; startDate: string; endDate: string }) => {
    const res = await api.post('/accounting/periods', data);
    return res.data as AccountingPeriod;
  },
  closePeriod: async (id: string) => {
    const res = await api.post(`/accounting/periods/${id}/close`);
    return res.data as AccountingPeriod;
  },
  reopenPeriod: async (id: string) => {
    const res = await api.post(`/accounting/periods/${id}/reopen`);
    return res.data as AccountingPeriod;
  },

  // Month close
  monthCloseStatus: async (month: string) => {
    const res = await api.get('/accounting/month-close-status', { params: { month } });
    return res.data;
  },

  // Cost centres
  getCostCentres: async () => {
    const res = await api.get('/accounting/cost-centres');
    return res.data;
  },
  createCostCentre: async (data: { code: string; name: string; nameAr?: string; parentId?: string }) => {
    const res = await api.post('/accounting/cost-centres', data);
    return res.data;
  },
  updateCostCentre: async (id: string, data: any) => {
    const res = await api.put(`/accounting/cost-centres/${id}`, data);
    return res.data;
  },

  // Dashboard summary
  dashboardSummary: async () => {
    const res = await api.get('/accounting/dashboard-summary');
    return res.data;
  },
};
