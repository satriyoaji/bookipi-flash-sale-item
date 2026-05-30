import { PurchaseCommand, PurchaseResult } from '../../shared/types';

/**
 * Strategy interface for post-reservation purchase processing.
 * The Redis Lua reservation has already succeeded before execute() is called.
 */
export interface IPurchaseStrategy {
  execute(cmd: PurchaseCommand): Promise<PurchaseResult>;
}
