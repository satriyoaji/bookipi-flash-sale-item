import { CheckUserPurchase } from '../../src/application/use-cases/CheckUserPurchase';
import { Purchase } from '../../src/domain/entities/Purchase';
import { PurchaseStatus } from '../../src/domain/value-objects/PurchaseStatus';
import { IPurchaseRepository } from '../../src/domain/repositories/IPurchaseRepository';
import { IStockService } from '../../src/application/services/StockService';

jest.mock('../../src/config/redis', () => ({
  getRedisClient: jest.fn(),
}));

import { getRedisClient } from '../../src/config/redis';

const SALE_ID = 'sale1';
const USER_ID = 'user1';

function makePurchaseRepo(purchase: Purchase | null): jest.Mocked<IPurchaseRepository> {
  return {
    upsertConfirmed: jest.fn(),
    findByUserAndSale: jest.fn().mockResolvedValue(purchase),
    countConfirmedBySale: jest.fn(),
    deleteAll: jest.fn(),
  };
}

function makeStockService(hasLock: boolean): jest.Mocked<IStockService> {
  return {
    initStock: jest.fn(),
    getStock: jest.fn(),
    reserve: jest.fn(),
    rollback: jest.fn(),
    cacheStatus: jest.fn(),
    getCachedStatus: jest.fn(),
    hasUserLock: jest.fn().mockResolvedValue(hasLock),
  };
}

function makeRedisMock(result: string | null) {
  return { get: jest.fn().mockResolvedValue(result) };
}

describe('CheckUserPurchase use case', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns confirmed when MongoDB has a CONFIRMED record', async () => {
    const confirmedAt = new Date('2024-01-01T10:00:00Z');
    const purchase = new Purchase({
      id: 'p1',
      saleId: SALE_ID,
      userId: USER_ID,
      status: PurchaseStatus.CONFIRMED,
      createdAt: new Date(),
      confirmedAt,
    });

    (getRedisClient as jest.Mock).mockReturnValue(makeRedisMock(null));
    const useCase = new CheckUserPurchase(makePurchaseRepo(purchase), makeStockService(false));
    const result = await useCase.execute(USER_ID, SALE_ID);

    expect(result.status).toBe('confirmed');
    expect(result.purchaseId).toBe('p1');
    expect(result.confirmedAt).toBe(confirmedAt.toISOString());
  });

  it('returns not_purchased when MongoDB has a PENDING record (falls through to Redis)', async () => {
    const purchase = new Purchase({
      id: 'p2',
      saleId: SALE_ID,
      userId: USER_ID,
      status: PurchaseStatus.PENDING,
      createdAt: new Date(),
    });

    (getRedisClient as jest.Mock).mockReturnValue(makeRedisMock(null));
    const useCase = new CheckUserPurchase(makePurchaseRepo(purchase), makeStockService(false));
    const result = await useCase.execute(USER_ID, SALE_ID);

    expect(result.status).toBe('not_purchased');
  });

  it('returns confirmed from Redis result key', async () => {
    (getRedisClient as jest.Mock).mockReturnValue(makeRedisMock('confirmed'));
    const useCase = new CheckUserPurchase(makePurchaseRepo(null), makeStockService(false));
    const result = await useCase.execute(USER_ID, SALE_ID);

    expect(result.status).toBe('confirmed');
    expect(result.userId).toBe(USER_ID);
  });

  it('returns failed from Redis result key with reason', async () => {
    (getRedisClient as jest.Mock).mockReturnValue(makeRedisMock('failed:DB_ERROR'));
    const useCase = new CheckUserPurchase(makePurchaseRepo(null), makeStockService(false));
    const result = await useCase.execute(USER_ID, SALE_ID);

    expect(result.status).toBe('failed');
    expect(result.reason).toBe('DB_ERROR');
  });

  it('returns failed from Redis result key with UNKNOWN reason when no colon', async () => {
    (getRedisClient as jest.Mock).mockReturnValue(makeRedisMock('failed'));
    const useCase = new CheckUserPurchase(makePurchaseRepo(null), makeStockService(false));
    const result = await useCase.execute(USER_ID, SALE_ID);

    expect(result.status).toBe('failed');
    expect(result.reason).toBe('UNKNOWN');
  });

  it('returns pending when user holds a Redis lock', async () => {
    (getRedisClient as jest.Mock).mockReturnValue(makeRedisMock(null));
    const useCase = new CheckUserPurchase(makePurchaseRepo(null), makeStockService(true));
    const result = await useCase.execute(USER_ID, SALE_ID);

    expect(result.status).toBe('pending');
    expect(result.message).toMatch(/process/i);
  });

  it('returns not_purchased when no record or lock exists', async () => {
    (getRedisClient as jest.Mock).mockReturnValue(makeRedisMock(null));
    const useCase = new CheckUserPurchase(makePurchaseRepo(null), makeStockService(false));
    const result = await useCase.execute(USER_ID, SALE_ID);

    expect(result.status).toBe('not_purchased');
    expect(result.message).toBeDefined();
  });
});
