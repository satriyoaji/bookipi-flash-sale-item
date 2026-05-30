import { IPurchaseStrategy } from './IPurchaseStrategy';
import { IPurchaseRepository } from '../../domain/repositories/IPurchaseRepository';
import { IStockService } from '../services/StockService';
import { PurchaseStatus } from '../../domain/value-objects/PurchaseStatus';
import { PurchaseCommand, PurchaseResult } from '../../shared/types';
import { PurchaseFailedError } from '../../shared/errors/DomainError';
import { logger } from '../../shared/utils/logger';

/**
 * SYNC strategy (default): writes the confirmed purchase to MongoDB inline.
 * On any DB failure, immediately rolls back the Redis reservation
 * (compensating transaction) so no stock is leaked.
 */
export class SyncPurchaseStrategy implements IPurchaseStrategy {
  constructor(
    private readonly purchaseRepo: IPurchaseRepository,
    private readonly stockService: IStockService,
  ) {}

  async execute(cmd: PurchaseCommand): Promise<PurchaseResult> {
    try {
      const purchase = await this.purchaseRepo.upsertConfirmed({
        saleId: cmd.saleId,
        userId: cmd.userId,
        status: PurchaseStatus.CONFIRMED,
        confirmedAt: new Date(),
      });

      logger.info(
        { userId: cmd.userId, saleId: cmd.saleId, purchaseMode: 'sync' },
        'Purchase confirmed (sync)',
      );

      return {
        purchaseId: purchase.id,
        status: 'confirmed',
        httpStatus: 200,
        mode: 'sync',
        confirmedAt: (purchase.confirmedAt ?? new Date()).toISOString(),
      };
    } catch (err) {
      logger.error(
        { err, userId: cmd.userId, saleId: cmd.saleId, purchaseMode: 'sync' },
        'Sync purchase failed — rolling back Redis',
      );
      await this.stockService.rollback(cmd.saleId, cmd.userId);
      throw new PurchaseFailedError(500, 'DB_ERROR');
    }
  }
}
