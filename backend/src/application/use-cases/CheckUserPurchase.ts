import { IPurchaseRepository } from '../../domain/repositories/IPurchaseRepository';
import { IStockService } from '../services/StockService';
import { getRedisClient } from '../../config/redis';
import { PurchaseStatus } from '../../domain/value-objects/PurchaseStatus';

export interface PurchaseStatusResult {
  status: 'confirmed' | 'pending' | 'not_purchased' | 'failed';
  purchaseId?: string;
  userId?: string;
  saleId?: string;
  confirmedAt?: string;
  message?: string;
  reason?: string;
}

/**
 * Resolves the purchase status for polling (async mode) or direct lookup.
 * Priority: MongoDB confirmed record → Redis async result key → user lock.
 */
export class CheckUserPurchase {
  constructor(
    private readonly purchaseRepo: IPurchaseRepository,
    private readonly stockService: IStockService,
  ) {}

  async execute(userId: string, saleId: string): Promise<PurchaseStatusResult> {
    // 1. Confirmed record in MongoDB is the strongest signal.
    const purchase = await this.purchaseRepo.findByUserAndSale(userId, saleId);
    if (purchase && purchase.status === PurchaseStatus.CONFIRMED) {
      return {
        status: 'confirmed',
        purchaseId: purchase.id,
        userId,
        saleId,
        confirmedAt: purchase.confirmedAt?.toISOString(),
      };
    }

    // 2. Async result key written by the worker.
    const redis = getRedisClient();
    const resultKey = `purchase:result:${userId}:${saleId}`;
    const result = await redis.get(resultKey);
    if (result) {
      if (result === 'confirmed') {
        return { status: 'confirmed', userId, saleId };
      }
      if (result.startsWith('failed')) {
        const reason = result.split(':')[1] ?? 'UNKNOWN';
        return {
          status: 'failed',
          message: 'Purchase could not be completed',
          reason,
        };
      }
    }

    // 3. User holds a Redis lock but no record yet → still processing.
    const hasLock = await this.stockService.hasUserLock(saleId, userId);
    if (hasLock) {
      return { status: 'pending', message: 'Purchase is still being processed' };
    }

    return {
      status: 'not_purchased',
      message: 'No purchase record found for this user',
    };
  }
}
