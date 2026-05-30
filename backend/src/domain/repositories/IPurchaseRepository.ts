import { Purchase } from '../entities/Purchase';
import { PurchaseStatus } from '../value-objects/PurchaseStatus';

export interface CreatePurchaseInput {
  saleId: string;
  userId: string;
  status: PurchaseStatus;
  confirmedAt?: Date;
}

export interface IPurchaseRepository {
  /**
   * Idempotent upsert keyed by (saleId, userId). Returns the persisted
   * purchase. Safe to call multiple times (worker retries) — the unique
   * compound index guarantees only one record exists.
   */
  upsertConfirmed(input: CreatePurchaseInput): Promise<Purchase>;
  findByUserAndSale(userId: string, saleId: string): Promise<Purchase | null>;
  countConfirmedBySale(saleId: string): Promise<number>;
  deleteAll(): Promise<void>;
}
