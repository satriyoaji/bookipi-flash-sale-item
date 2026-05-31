import { AttemptPurchase } from '../../src/application/use-cases/AttemptPurchase';
import { FlashSale } from '../../src/domain/entities/FlashSale';
import { Purchase } from '../../src/domain/entities/Purchase';
import { PurchaseStatus } from '../../src/domain/value-objects/PurchaseStatus';
import { IFlashSaleRepository } from '../../src/domain/repositories/IFlashSaleRepository';
import { IPurchaseRepository } from '../../src/domain/repositories/IPurchaseRepository';
import { IStockService } from '../../src/application/services/StockService';
import { IQueueService } from '../../src/application/services/QueueService';
import { IPurchaseModeService } from '../../src/application/services/PurchaseModeService';
import { ReservationOutcome } from '../../src/shared/types';
import {
  SaleNotActiveError,
  ServiceUnavailableError,
} from '../../src/shared/errors/DomainError';

const SALE_ID = 'sale-branch-test';

function makeSale(startOffsetMs: number, endOffsetMs: number): FlashSale {
  const now = Date.now();
  return new FlashSale({
    id: SALE_ID,
    productName: 'Widget',
    totalStock: 100,
    startTime: new Date(now + startOffsetMs),
    endTime: new Date(now + endOffsetMs),
    createdAt: new Date(now),
  });
}

function makeUseCase(opts: {
  sale?: FlashSale | null;
  reserve?: ReservationOutcome;
  mode?: 'sync' | 'async';
}) {
  const flashSaleRepo: jest.Mocked<IFlashSaleRepository> = {
    create: jest.fn(),
    findById: jest.fn().mockResolvedValue(opts.sale === undefined ? makeSale(-1000, 60_000) : opts.sale),
    findLatest: jest.fn(),
    deleteAll: jest.fn(),
  };

  const purchaseRepo: jest.Mocked<IPurchaseRepository> = {
    upsertConfirmed: jest.fn().mockResolvedValue(
      new Purchase({
        id: 'p1',
        saleId: SALE_ID,
        userId: 'u1',
        status: PurchaseStatus.CONFIRMED,
        createdAt: new Date(),
        confirmedAt: new Date(),
      }),
    ),
    findByUserAndSale: jest.fn(),
    countConfirmedBySale: jest.fn(),
    deleteAll: jest.fn(),
  };

  const stockService: jest.Mocked<IStockService> = {
    initStock: jest.fn(),
    getStock: jest.fn(),
    reserve: jest.fn().mockResolvedValue(opts.reserve ?? 'reserved'),
    rollback: jest.fn().mockResolvedValue(undefined),
    cacheStatus: jest.fn(),
    getCachedStatus: jest.fn(),
    hasUserLock: jest.fn(),
  };

  const queueService: jest.Mocked<IQueueService> = {
    publishPurchase: jest.fn().mockResolvedValue(undefined),
    isAvailable: jest.fn().mockReturnValue(true),
  };

  const modeService: jest.Mocked<IPurchaseModeService> = {
    getMode: jest.fn().mockResolvedValue(opts.mode ?? 'sync'),
    getModeWithSource: jest.fn(),
    setMode: jest.fn(),
  };

  const useCase = new AttemptPurchase({
    flashSaleRepo,
    stockService,
    modeService,
    strategyDeps: { purchaseRepo, stockService, queueService },
  });

  return { useCase, stockService };
}

const cmd = { userId: 'u1', saleId: SALE_ID };

describe('AttemptPurchase — missing branches', () => {
  it('throws SaleNotActiveError (ended) for a past sale', async () => {
    const endedSale = makeSale(-120_000, -60_000);
    const { useCase, stockService } = makeUseCase({ sale: endedSale });
    await expect(useCase.execute(cmd)).rejects.toBeInstanceOf(SaleNotActiveError);
    expect(stockService.reserve).not.toHaveBeenCalled();
  });

  it('throws ServiceUnavailableError when stock key is missing (no_stock_key)', async () => {
    const { useCase } = makeUseCase({ reserve: 'no_stock_key' });
    await expect(useCase.execute(cmd)).rejects.toBeInstanceOf(ServiceUnavailableError);
  });

  it('throws ServiceUnavailableError for unexpected reservation outcome', async () => {
    const { useCase } = makeUseCase({ reserve: 'unexpected' as ReservationOutcome });
    await expect(useCase.execute(cmd)).rejects.toBeInstanceOf(ServiceUnavailableError);
  });
});
