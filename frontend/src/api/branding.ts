import api from './client';

export interface BrandingPayload {
  companyNameEn?: string;
  companyNameAr?: string;
  subtitleEn?: string;
  subtitleAr?: string;
  vatNumber?: string;
  logoPath?: string;
  footerEn?: string;
  footerAr?: string;
}

export interface QuoteDefaultsPayload {
  taxPct?: number;
  deliveryTermsEn?: string;
  deliveryTermsAr?: string;
  paymentTermsEn?: string;
  paymentTermsAr?: string;
  warrantyEn?: string;
  warrantyAr?: string;
  offerValidityEn?: string;
  offerValidityAr?: string;
  terms?: Array<{ en?: string; ar?: string }>;
}

export const brandingApi = {
  get: () => api.get<{ branding: BrandingPayload; quoteDefaults: QuoteDefaultsPayload }>('/settings/branding'),
  update: (payload: { branding?: BrandingPayload; quoteDefaults?: QuoteDefaultsPayload }) =>
    api.put('/settings/branding', payload),
};
