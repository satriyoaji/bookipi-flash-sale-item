import { apiClient } from './client';
import { SaleStatus } from '../types/api.types';

export const saleApi = {
  getStatus: async (): Promise<SaleStatus> => {
    const { data } = await apiClient.get<SaleStatus>('/sale/status');
    return data;
  },
};
