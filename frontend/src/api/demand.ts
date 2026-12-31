import api from './client';

export interface DemandRow {
  materialId: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  onHand: number;
  reserved: number;
  onOrder: number;
  requiredFromPcoDrafts: number;
  requiredFromOrders: number;
  totalRequired: number;
  shortage: number;
}

export const demandApi = {
  aggregate: (materialCategory?: string) =>
    api.get<DemandRow[]>('/demand/aggregate', { params: materialCategory ? { materialCategory } : {} }),
  generatePo: (payload: { supplierId: string; materialIds: string[] }) =>
    api.post('/demand/generate-po', payload),
};
