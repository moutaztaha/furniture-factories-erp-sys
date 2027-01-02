import type { AxiosRequestConfig } from 'axios';
import api from './client';

export type ZatcaEnvironment = 'NON_PRODUCTION' | 'SIMULATION' | 'PRODUCTION';
export type ZatcaInvoiceSubType = 'SIMPLIFIED' | 'STANDARD';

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
  environment?: ZatcaEnvironment;
  invoiceSubType?: ZatcaInvoiceSubType;
  csrPem?: string | null;
  complianceRequestId?: string | null;
  productionRequestId?: string | null;
  isProductionCsid?: boolean;
  hasPrivateKey?: boolean;
  hasCsidSecret?: boolean;
  hasCertificate?: boolean;
  pendingEnvironment?: ZatcaEnvironment | null;
  isOnboarded?: boolean;
}

export interface ZatcaInvoice {
  id: string;
  salesInvoiceId: string;
  uuid: string;
  invoiceHash: string;
  previousHash: string;
  qrCode: string;
  xmlContent?: string;
  clearedXml?: string | null;
  invoiceSubType?: ZatcaInvoiceSubType;
  environment?: ZatcaEnvironment;
  validationReport?: any;
  status: 'PENDING' | 'REPORTED' | 'CLEARED' | 'REJECTED';
  zatcaResponse?: any;
  submittedAt?: string;
  createdAt: string;
}

// The client repeats a failed request, and queues it when offline. ZATCA takes an OTP only once, and the
// user decides when to submit an invoice again.
const once = { _noRetry: true, _skipQueue: true } as AxiosRequestConfig;

export const zatcaApi = {
  getConfig: async () => {
    const res = await api.get('/zatca/config');
    return res.data as ZatcaConfig | null;
  },
  saveConfig: async (data: Partial<ZatcaConfig>) => {
    const res = await api.put('/zatca/config', data);
    return res.data as ZatcaConfig;
  },
  generateCsr: async (data?: {
    commonName?: string;
    serialNumber?: string;
    organizationUnitName?: string;
    locationAddress?: string;
    businessCategory?: string;
    invoiceType?: string;
    environment?: ZatcaEnvironment;
  }) => {
    const res = await api.post('/zatca/onboard/csr', data || {});
    return res.data as { csrPem: string; environment: ZatcaEnvironment; hasPrivateKey: boolean };
  },
  onboardCompliance: async (otp: string) => {
    const res = await api.post('/zatca/onboard/compliance', { otp }, once);
    return res.data as { requestId: string; isProductionCsid: boolean; config: ZatcaConfig };
  },
  onboardProduction: async () => {
    const res = await api.post('/zatca/onboard/production', undefined, once);
    return res.data as { requestId: string; isProductionCsid: boolean; config: ZatcaConfig };
  },
  generate: async (salesInvoiceId: string, invoiceSubType?: ZatcaInvoiceSubType) => {
    const res = await api.post(
      `/zatca/generate/${salesInvoiceId}`,
      invoiceSubType ? { invoiceSubType } : undefined,
    );
    return res.data as ZatcaInvoice;
  },
  validate: async (zatcaInvoiceId: string) => {
    const res = await api.post(`/zatca/validate/${zatcaInvoiceId}`);
    return res.data;
  },
  submit: async (zatcaInvoiceId: string) => {
    const res = await api.post(`/zatca/submit/${zatcaInvoiceId}`, undefined, once);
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
