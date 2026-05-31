import { AttemptPurchase } from '../../src/application/use-cases/AttemptPurchase';
import { FlashSale } from '../../src/domain/entities/FlashSale';
import { Purchase } from '../../src/domain/entities/Purchase';
import { PurchaseStatus } from '../../src/domain/value-objects/PurchaseStatus';
import { IFlashSaleRepository } from '../../src/domain/repositories/IFlashSaleRepository';
import { IPurchaseRepository } from '../../src/domain/repositories/IPurchaseRepository';
import { IStockService } from '../../src/application/services/StockService';
import { IQueueService } from '../../src/application/services/QueueService';
import { IPurchaseModeService } from '../../src/application/services/PurchaseModeService';
import { ReservationOutcome, PurchaseMode } from '../../src/shared/types';
import {
  SoldOutError,
  AlreadyPurchasedError,
  SaleNotActiveError,
  NoActiveSaleError,
  PurchaseFailedError,
} from '../../src/shared/errors/DomainError';

const SALE_ID = '64b7f0c2e1a2b3c4d5e6f7a8';

function activeSale(): FlashSale {
  const now = Date.now();
  return new FlashSale({
    id: SALE_ID,
    productName: 'Widget',
    totalStock: 100,
    startTime: new Date(now - 1000),
    endTime: new Date(now + 60_000),
    createdAt: new Date(now - 2000),
  });
}

function makeMocks(opts: {
  sale?: FlashSale | null;
  reserve?: ReservationOutcome;
  mode?: PurchaseMode;
  upsertThrows?: boolean;
  publishThrows?: boolean;
}) {
  const flashSaleRepo: jest.Mocked<IFlashSaleRepository> = {
    create: jest.fn(),
    findById: jest.fn().mockResolvedValue(opts.sale === undefined ? activeSale() : opts.sale),
    findLatest: jest.fn(),
    deleteAll: jest.fn(),
  };

  const purchaseRepo: jest.Mocked<IPurchaseRepository> = {
    upsertConfirmed: jest.fn().mockImplementation(async () => {
      if (opts.upsertThrows) throw new Error('db down');
      return new Purchase({
        id: 'p1',
        saleId: SALE_ID,
        userId: 'u1',
        status: PurchaseStatus.CONFIRMED,
        createdAt: new Date(),
        confirmedAt: new Date(),
      });
    }),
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
    publishPurchase: jest.fn().mockImplementation(async () => {
      if (opts.publishThrows) throw new Error('queue down');
    }),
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

  return { useCase, flashSaleRepo, purchaseRepo, stockService, queueService, modeService };
}

const cmd = { userId: 'u1', saleId: SALE_ID };

describe('AttemptPurchase use case', () => {
  it('confirms a purchase in sync mode (200)', async () => {
    const { useCase, stockService, purchaseRepo } = makeMocks({ mode: 'sync' });
    const res = await useCase.execute(cmd);
    expect(res.status).toBe('confirmed');
    expect(res.httpStatus).toBe(200);
    expect(stockService.reserve).toHaveBeenCalledWith(SALE_ID, 'u1');
    expect(purchaseRepo.upsertConfirmed).toHaveBeenCalled();
  });

  it('queues a purchase in async mode (202)', async () => {
    const { useCase, queueService } = makeMocks({ mode: 'async' });
    const res = await useCase.execute(cmd);
    expect(res.status).toBe('queued');
    expect(res.httpStatus).toBe(202);
    expect(queueService.publishPurchase).toHaveBeenCalled();
  });

  it('throws SoldOutError when Redis reports sold_out', async () => {
    const { useCase } = makeMocks({ reserve: 'sold_out' });
    await expect(useCase.execute(cmd)).rejects.toBeInstanceOf(SoldOutError);
  });

  it('throws AlreadyPurchasedError when user already locked', async () => {
    const { useCase } = makeMocks({ reserve: 'already_purchased' });
    await expect(useCase.execute(cmd)).rejects.toBeInstanceOf(AlreadyPurchasedError);
  });

  it('throws NoActiveSaleError when sale missing', async () => {
    const { useCase } = makeMocks({ sale: null });
    await expect(useCase.execute(cmd)).rejects.toBeInstanceOf(NoActiveSaleError);
  });

  it('rolls back Redis when sync DB write fails', async () => {
    const { useCase, stockService } = makeMocks({ mode: 'sync', upsertThrows: true });
    await expect(useCase.execute(cmd)).rejects.toBeInstanceOf(PurchaseFailedError);
    expect(stockService.rollback).toHaveBeenCalledWith(SALE_ID, 'u1');
  });

  it('rolls back Redis when async publish fails', async () => {
    const { useCase, stockService } = makeMocks({ mode: 'async', publishThrows: true });
    await expect(useCase.execute(cmd)).rejects.toBeInstanceOf(PurchaseFailedError);
    expect(stockService.rollback).toHaveBeenCalledWith(SALE_ID, 'u1');
  });

  it('rejects purchase for an upcoming sale', async () => {
    const now = Date.now();
    const upcoming = new FlashSale({
      id: SALE_ID,
      productName: 'Widget',
      totalStock: 100,
      startTime: new Date(now + 60_000),
      endTime: new Date(now + 120_000),
      createdAt: new Date(now),
    });
    const { useCase, stockService } = makeMocks({ sale: upcoming });
    await expect(useCase.execute(cmd)).rejects.toBeInstanceOf(SaleNotActiveError);
    expect(stockService.reserve).not.toHaveBeenCalled();
  });
});
