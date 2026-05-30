import { apiClient } from './client';
import { PurchaseResponse, PurchaseStatusResponse } from '../types/api.types';

export const purchaseApi = {
  attempt: async (userId: string, saleId: string): Promise<PurchaseResponse> => {
    const { data } = await apiClient.post<PurchaseResponse>('/purchase', {
      userId,
      saleId,
    });
    return data;
  },

  getStatus: async (
    userId: string,
    saleId: string,
  ): Promise<PurchaseStatusResponse> => {
    const { data } = await apiClient.get<PurchaseStatusResponse>(
      '/purchase/status',
      { params: { userId, saleId } },
    );
    return data;
  },
};
