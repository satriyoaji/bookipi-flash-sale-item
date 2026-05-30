import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { purchaseApi } from '../api/purchase.api';
import { ApiError, PurchaseResponse } from '../types/api.types';
import { useAppStore } from '../store/useAppStore';

export interface PurchaseError {
  code: string;
  message: string;
}

function normalizeError(err: unknown): PurchaseError {
  const axiosErr = err as AxiosError<ApiError>;
  const apiError = axiosErr.response?.data?.error;
  if (apiError) {
    return { code: apiError.code, message: apiError.message };
  }
  return { code: 'NETWORK_ERROR', message: 'Could not reach the server. Try again.' };
}

/**
 * Handles a purchase attempt. Works for both modes:
 *  - sync  → resolves with status 'confirmed' (HTTP 200)
 *  - async → resolves with status 'queued' (HTTP 202); the page then polls
 *    /purchase/status for the final outcome.
 */
export function usePurchase(saleId: string | undefined) {
  const queryClient = useQueryClient();
  const { setPurchaseId, setPurchaseAttempted } = useAppStore();

  return useMutation<PurchaseResponse, PurchaseError, string>({
    mutationFn: async (userId: string) => {
      if (!saleId) throw { code: 'NO_SALE', message: 'No active sale' };
      try {
        return await purchaseApi.attempt(userId, saleId);
      } catch (err) {
        throw normalizeError(err);
      }
    },
    onSuccess: (data) => {
      setPurchaseId(data.purchaseId);
      setPurchaseAttempted(true);
      // Refresh stock immediately after a purchase.
      void queryClient.invalidateQueries({ queryKey: ['sale-status'] });
    },
  });
}
