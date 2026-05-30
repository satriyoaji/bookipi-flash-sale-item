export type PurchaseMode = 'sync' | 'async';

export type PurchaseModeSource = 'redis' | 'env' | 'default';

export interface PurchaseMessage {
  purchaseId: string;
  saleId: string;
  userId: string;
  timestamp: string;
  retryCount: number;
}

export interface PurchaseCommand {
  userId: string;
  saleId: string;
}

export interface PurchaseResult {
  purchaseId: string;
  status: 'confirmed' | 'queued';
  httpStatus: 200 | 202;
  mode: PurchaseMode;
  confirmedAt?: string;
  message?: string;
}

/** Result of the atomic Redis reservation Lua script. */
export type ReservationOutcome =
  | 'reserved'
  | 'sold_out'
  | 'already_purchased'
  | 'no_stock_key';

export interface SaleStatusDTO {
  saleId: string;
  productName: string;
  status: string;
  startTime: string;
  endTime: string;
  stockRemaining: number;
  totalStock: number;
  serverTime: string;
}
