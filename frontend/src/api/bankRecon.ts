import api from './client';

export interface BankStatementEntry {
  id: string;
  statementId: string;
  transactionDate: string;
  valueDate?: string;
  reference?: string;
  description: string;
  debit: number;
  credit: number;
  balance?: number;
  matchedPaymentId?: string;
  matchedExpenseId?: string;
  matchStatus: 'UNMATCHED' | 'MATCHED' | 'MANUAL';
  notes?: string;
}

export interface BankStatement {
  id: string;
  cashAccountId: string;
  statementDate: string;
  fileName?: string;
  importedAt: string;
  entries: BankStatementEntry[];
}

export interface ReconSummary {
  statementId: string;
  total: number;
  matched: number;
  unmatched: number;
  totalDebit: number;
  totalCredit: number;
  unmatchedDebit: number;
  unmatchedCredit: number;
  reconciled: boolean;
}

export const bankReconApi = {
  import: async (cashAccountId: string, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('cashAccountId', cashAccountId);
    const res = await api.post('/bank-recon/import', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
    return res.data;
  },
  findAll: async (cashAccountId?: string) => {
    const params: any = {};
    if (cashAccountId) params.cashAccountId = cashAccountId;
    const res = await api.get('/bank-recon/statements', { params });
    return res.data as BankStatement[];
  },
  findOne: async (id: string) => {
    const res = await api.get(`/bank-recon/statements/${id}`);
    return res.data as BankStatement;
  },
  summary: async (id: string) => {
    const res = await api.get(`/bank-recon/statements/${id}/summary`);
    return res.data as ReconSummary;
  },
  manualMatch: async (entryId: string, dto: { paymentId?: string; expenseId?: string }) => {
    const res = await api.post(`/bank-recon/entries/${entryId}/match`, dto);
    return res.data;
  },
  unmatch: async (entryId: string) => {
    const res = await api.post(`/bank-recon/entries/${entryId}/unmatch`);
    return res.data;
  },
  rerunAutoMatch: async (statementId: string) => {
    const res = await api.post(`/bank-recon/statements/${statementId}/auto-match`);
    return res.data;
  },
};
