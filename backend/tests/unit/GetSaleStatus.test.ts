import { GetSaleStatus } from '../../src/application/use-cases/GetSaleStatus';
import { FlashSale } from '../../src/domain/entities/FlashSale';
import { IFlashSaleRepository } from '../../src/domain/repositories/IFlashSaleRepository';
import { IStockService } from '../../src/application/services/StockService';
import { NoActiveSaleError } from '../../src/shared/errors/DomainError';

function makeActiveSale(): FlashSale {
  const now = Date.now();
  return new FlashSale({
    id: 'sale1',
    productName: 'Widget',
    totalStock: 100,
    startTime: new Date(now - 60_000),
    endTime: new Date(now + 60_000),
    createdAt: new Date(now - 120_000),
  });
}

function makeRepo(sale: FlashSale | null): jest.Mocked<IFlashSaleRepository> {
  return {
    create: jest.fn(),
    findById: jest.fn(),
    findLatest: jest.fn().mockResolvedValue(sale),
    deleteAll: jest.fn(),
  };
}

function makeStockService(opts: {
  stock?: number;
  getStockThrows?: boolean;
  cacheThrows?: boolean;
}): jest.Mocked<IStockService> {
  return {
    initStock: jest.fn(),
    getStock: jest.fn().mockImplementation(async () => {
      if (opts.getStockThrows) throw new Error('Redis down');
      return opts.stock ?? 50;
    }),
    reserve: jest.fn(),
    rollback: jest.fn(),
    cacheStatus: jest.fn().mockImplementation(async () => {
      if (opts.cacheThrows) throw new Error('Cache write failed');
    }),
    getCachedStatus: jest.fn(),
    hasUserLock: jest.fn(),
  };
}

describe('GetSaleStatus use case', () => {
  it('throws NoActiveSaleError when no sale exists', async () => {
    const useCase = new GetSaleStatus(makeRepo(null), makeStockService({}));
    await expect(useCase.execute()).rejects.toBeInstanceOf(NoActiveSaleError);
  });

  it('returns status DTO for an active sale', async () => {
    const sale = makeActiveSale();
    const useCase = new GetSaleStatus(makeRepo(sale), makeStockService({ stock: 42 }));
    const result = await useCase.execute();

    expect(result.saleId).toBe('sale1');
    expect(result.productName).toBe('Widget');
    expect(result.status).toBe('active');
    expect(result.stockRemaining).toBe(42);
    expect(result.totalStock).toBe(100);
    expect(result.startTime).toBeDefined();
    expect(result.endTime).toBeDefined();
    expect(result.serverTime).toBeDefined();
  });

  it('falls back to totalStock when Redis is unavailable', async () => {
    const sale = makeActiveSale();
    const useCase = new GetSaleStatus(makeRepo(sale), makeStockService({ getStockThrows: true }));
    const result = await useCase.execute();

    expect(result.stockRemaining).toBe(100);
  });

  it('returns sold_out status when stock is 0', async () => {
    const sale = makeActiveSale();
    const useCase = new GetSaleStatus(makeRepo(sale), makeStockService({ stock: 0 }));
    const result = await useCase.execute();

    expect(result.status).toBe('sold_out');
  });

  it('returns upcoming status for a future sale', async () => {
    const now = Date.now();
    const upcomingSale = new FlashSale({
      id: 'sale2',
      productName: 'Future Widget',
      totalStock: 50,
      startTime: new Date(now + 60_000),
      endTime: new Date(now + 120_000),
      createdAt: new Date(now),
    });
    const useCase = new GetSaleStatus(makeRepo(upcomingSale), makeStockService({ stock: 50 }));
    const result = await useCase.execute();

    expect(result.status).toBe('upcoming');
  });

  it('returns ended status for a past sale', async () => {
    const now = Date.now();
    const endedSale = new FlashSale({
      id: 'sale3',
      productName: 'Old Widget',
      totalStock: 50,
      startTime: new Date(now - 120_000),
      endTime: new Date(now - 60_000),
      createdAt: new Date(now - 180_000),
    });
    const useCase = new GetSaleStatus(makeRepo(endedSale), makeStockService({ stock: 10 }));
    const result = await useCase.execute();

    expect(result.status).toBe('ended');
  });

  it('silently ignores cache write failures', async () => {
    const sale = makeActiveSale();
    const useCase = new GetSaleStatus(makeRepo(sale), makeStockService({ stock: 5, cacheThrows: true }));
    await expect(useCase.execute()).resolves.toBeDefined();
  });
});
