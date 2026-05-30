import { IPurchaseStrategy } from '../strategies/IPurchaseStrategy';
import { SyncPurchaseStrategy } from '../strategies/SyncPurchaseStrategy';
import { AsyncPurchaseStrategy } from '../strategies/AsyncPurchaseStrategy';
import { IPurchaseRepository } from '../../domain/repositories/IPurchaseRepository';
import { IStockService } from '../services/StockService';
import { IQueueService } from '../services/QueueService';
import { PurchaseMode } from '../../shared/types';

export interface StrategyDeps {
  purchaseRepo: IPurchaseRepository;
  stockService: IStockService;
  queueService: IQueueService;
}

/**
 * Selects the post-reservation processing strategy based on the active mode.
 * Defaults to sync for any unexpected value.
 */
export class PurchaseStrategyFactory {
  static create(mode: PurchaseMode, deps: StrategyDeps): IPurchaseStrategy {
    if (mode === 'async') {
      return new AsyncPurchaseStrategy(deps.queueService, deps.stockService);
    }
    return new SyncPurchaseStrategy(deps.purchaseRepo, deps.stockService);
  }
}
