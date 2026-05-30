export enum PurchaseStatus {
  PENDING = 'pending',
  CONFIRMED = 'confirmed',
  FAILED = 'failed',
}

export type PurchaseStatusValue = `${PurchaseStatus}`;
