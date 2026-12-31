import api from './client';

export interface FixedAsset {
  id: string;
  tenantId: string;
  assetCode: string;
  name: string;
  nameAr?: string;
  category: string;
  acquisitionDate: string;
  acquisitionCost: number;
  residualValue: number;
  usefulLifeMonths: number;
  depreciationMethod: string;
  glAssetAccountId: string;
  glDepExpAccountId: string;
  glAccumDepAccountId: string;
  status: string;
  accumulatedDep: number;
  netBookValue: number;
  lastDepDate?: string;
  disposalDate?: string;
  disposalAmount?: number;
  disposalJeId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DepreciationRun {
  id: string;
  tenantId: string;
  runDate: string;
  month: string;
  totalAmount: number;
  assetCount: number;
  jeId?: string;
  createdAt: string;
}

export interface DepreciationScheduleEntry {
  month: string;
  openingNBV: number;
  depreciation: number;
  accumulatedDep: number;
  closingNBV: number;
}

export interface AssetRegisterRow {
  category: string;
  assetCount: number;
  totalCost: number;
  totalAccumDep: number;
  totalNBV: number;
}

export interface AssetRegister {
  categories: AssetRegisterRow[];
  totals: {
    assetCount: number;
    totalCost: number;
    totalAccumDep: number;
    totalNBV: number;
  };
}

export const fixedAssetsApi = {
  findAll: async (category?: string, status?: string) => {
    const params: any = {};
    if (category) params.category = category;
    if (status) params.status = status;
    const res = await api.get('/fixed-assets', { params });
    return res.data as FixedAsset[];
  },

  findOne: async (id: string) => {
    const res = await api.get(`/fixed-assets/${id}`);
    return res.data as FixedAsset;
  },

  create: async (data: Partial<FixedAsset>) => {
    const res = await api.post('/fixed-assets', data);
    return res.data as FixedAsset;
  },

  update: async (id: string, data: Partial<FixedAsset>) => {
    const res = await api.put(`/fixed-assets/${id}`, data);
    return res.data as FixedAsset;
  },

  dispose: async (id: string, data: { disposalDate: string; disposalAmount: number }) => {
    const res = await api.post(`/fixed-assets/${id}/dispose`, data);
    return res.data as FixedAsset;
  },

  runDepreciation: async (month: string) => {
    const res = await api.post('/fixed-assets/depreciation-run', { month });
    return res.data as DepreciationRun;
  },

  getSchedule: async (id: string) => {
    const res = await api.get(`/fixed-assets/${id}/schedule`);
    return res.data as DepreciationScheduleEntry[];
  },

  getRegister: async () => {
    const res = await api.get('/fixed-assets/register');
    return res.data as AssetRegister;
  },

  getDepreciationRuns: async () => {
    const res = await api.get('/fixed-assets/depreciation-runs');
    return res.data as DepreciationRun[];
  },
};
