import api from './client';

export interface ExchangeRate {
  id: string;
  tenantId: string;
  fromCurrency: string;
  toCurrency: string;
  rate: number;
  effectiveDate: string;
  source: string;
  createdAt: string;
}

export interface ConversionResult {
  from: string;
  to: string;
  amount: number;
  converted: number;
  rate: number;
  date: string;
}

export const currencyApi = {
  getRates: async (from?: string) => {
    const res = await api.get('/currency/rates', { params: from ? { from } : {} });
    return res.data as ExchangeRate[];
  },
  createRate: async (data: { fromCurrency: string; toCurrency?: string; rate: number; effectiveDate: string; source?: string }) => {
    const res = await api.post('/currency/rates', data);
    return res.data as ExchangeRate;
  },
  deleteRate: async (id: string) => {
    const res = await api.delete(`/currency/rates/${id}`);
    return res.data;
  },
  convert: async (from: string, to: string, amount: number, date?: string) => {
    const params: any = { from, to, amount };
    if (date) params.date = date;
    const res = await api.get('/currency/convert', { params });
    return res.data as ConversionResult;
  },
};
