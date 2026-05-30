import { useQuery } from '@tanstack/react-query';
import { saleApi } from '../api/sale.api';

export function useSaleStatus() {
  return useQuery({
    queryKey: ['sale-status'],
    queryFn: saleApi.getStatus,
    refetchInterval: 5000,
    staleTime: 2000,
  });
}
