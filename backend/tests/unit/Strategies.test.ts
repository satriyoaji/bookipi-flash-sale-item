import { SyncPurchaseStrategy } from '../../src/application/strategies/SyncPurchaseStrategy';
import { AsyncPurchaseStrategy } from '../../src/application/strategies/AsyncPurchaseStrategy';
import { Purchase } from '../../src/domain/entities/Purchase';
import { PurchaseStatus } from '../../src/domain/value-objects/PurchaseStatus';
import { IPurchaseRepository } from '../../src/domain/repositories/IPurchaseRepository';
import { IStockService } from '../../src/application/services/StockService';
import { IQueueService } from '../../src/application/services/QueueService';
import { PurchaseFailedError } from '../../src/shared/errors/DomainError';

const SALE_ID = 'sale1';
const cmd = { userId: 'u1', saleId: SALE_ID };

function makeStockService(): jest.Mocked<IStockService> {
  return {
    initStock: jest.fn(),
    getStock: jest.fn(),
    reserve: jest.fn(),
    rollback: jest.fn().mockResolvedValue(undefined),
    cacheStatus: jest.fn(),
    getCachedStatus: jest.fn(),
    hasUserLock: jest.fn(),
  };
}

describe('SyncPurchaseStrategy', () => {
  it('returns confirmedAt from purchase when confirmedAt is undefined (fallback to new Date)', async () => {
    const purchaseRepo: jest.Mocked<IPurchaseRepository> = {
      upsertConfirmed: jest.fn().mockResolvedValue(
        new Purchase({
          id: 'p1',
          saleId: SALE_ID,
          userId: 'u1',
          status: PurchaseStatus.CONFIRMED,
          createdAt: new Date(),
          // confirmedAt intentionally omitted to trigger the ?? new Date() fallback
        }),
      ),
      findByUserAndSale: jest.fn(),
      countConfirmedBySale: jest.fn(),
      deleteAll: jest.fn(),
    };
    const stockService = makeStockService();
    const strategy = new SyncPurchaseStrategy(purchaseRepo, stockService);

    const result = await strategy.execute(cmd);
    expect(result.status).toBe('confirmed');
    expect(result.confirmedAt).toBeDefined();
    expect(result.mode).toBe('sync');
  });

  it('rolls back and throws PurchaseFailedError when upsert throws', async () => {
    const purchaseRepo: jest.Mocked<IPurchaseRepository> = {
      upsertConfirmed: jest.fn().mockRejectedValue(new Error('db down')),
      findByUserAndSale: jest.fn(),
      countConfirmedBySale: jest.fn(),
      deleteAll: jest.fn(),
    };
    const stockService = makeStockService();
    const strategy = new SyncPurchaseStrategy(purchaseRepo, stockService);

    await expect(strategy.execute(cmd)).rejects.toBeInstanceOf(PurchaseFailedError);
    expect(stockService.rollback).toHaveBeenCalledWith(SALE_ID, 'u1');
  });
});

describe('AsyncPurchaseStrategy', () => {
  it('queues a purchase and returns 202', async () => {
    const queueService: jest.Mocked<IQueueService> = {
      publishPurchase: jest.fn().mockResolvedValue(undefined),
      isAvailable: jest.fn().mockReturnValue(true),
    };
    const stockService = makeStockService();
    const strategy = new AsyncPurchaseStrategy(queueService, stockService);

    const result = await strategy.execute(cmd);
    expect(result.status).toBe('queued');
    expect(result.httpStatus).toBe(202);
    expect(result.mode).toBe('async');
    expect(queueService.publishPurchase).toHaveBeenCalled();
  });

  it('rolls back and throws PurchaseFailedError when publish throws', async () => {
    const queueService: jest.Mocked<IQueueService> = {
      publishPurchase: jest.fn().mockRejectedValue(new Error('queue down')),
      isAvailable: jest.fn().mockReturnValue(true),
    };
    const stockService = makeStockService();
    const strategy = new AsyncPurchaseStrategy(queueService, stockService);

    await expect(strategy.execute(cmd)).rejects.toBeInstanceOf(PurchaseFailedError);
    expect(stockService.rollback).toHaveBeenCalledWith(SALE_ID, 'u1');
  });
});
