import { PurchaseMode, PurchaseModeSource } from '../../shared/types';

/**
 * Abstraction over the purchase-mode flag with a priority chain:
 * Redis runtime flag → env var → hardcoded 'sync'.
 */
export interface IPurchaseModeService {
  getMode(): Promise<PurchaseMode>;
  getModeWithSource(): Promise<{ mode: PurchaseMode; source: PurchaseModeSource }>;
  setMode(mode: PurchaseMode): Promise<void>;
}
