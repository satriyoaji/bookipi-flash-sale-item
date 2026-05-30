import { useQuery } from '@tanstack/react-query';
import { purchaseApi } from '../api/purchase.api';

/**
 * Polls /purchase/status every 2s. Only enabled once a purchase has been
 * attempted in async mode (i.e. we received a 202 and need to learn the
 * final outcome). Stops polling once a terminal status is reached.
 */
export function usePurchaseStatus(
  userId: string,
  saleId: string | undefined,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['purchase-status', userId, saleId],
    queryFn: () => purchaseApi.getStatus(userId, saleId as string),
    enabled: enabled && !!userId && !!saleId,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      // Keep polling while pending; stop on terminal states.
      return status === 'pending' || status === undefined ? 2000 : false;
    },
  });
}
