export type SaleStatusValue = 'upcoming' | 'active' | 'ended' | 'sold_out';

export interface SaleStatus {
  saleId: string;
  productName: string;
  status: SaleStatusValue;
  startTime: string;
  endTime: string;
  stockRemaining: number;
  totalStock: number;
  serverTime: string;
}

export type PurchaseMode = 'sync' | 'async';

export interface PurchaseConfirmedResponse {
  purchaseId: string;
  status: 'confirmed';
  confirmedAt?: string;
  mode: PurchaseMode;
}

export interface PurchaseQueuedResponse {
  purchaseId: string;
  status: 'queued';
  message?: string;
  mode: PurchaseMode;
}

export type PurchaseResponse = PurchaseConfirmedResponse | PurchaseQueuedResponse;

export type PurchaseStatusValue =
  | 'confirmed'
  | 'pending'
  | 'not_purchased'
  | 'failed';

export interface PurchaseStatusResponse {
  status: PurchaseStatusValue;
  purchaseId?: string;
  userId?: string;
  saleId?: string;
  confirmedAt?: string;
  message?: string;
  reason?: string;
}

export interface ApiError {
  error: {
    code: string;
    message: string;
    statusCode: number;
    details?: unknown;
  };
}
