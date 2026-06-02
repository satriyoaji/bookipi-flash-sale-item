import { SeedFlashSale } from "../../src/application/use-cases/SeedFlashSale";
import { FlashSale } from "../../src/domain/entities/FlashSale";
import { IFlashSaleRepository } from "../../src/domain/repositories/IFlashSaleRepository";
import { IPurchaseRepository } from "../../src/domain/repositories/IPurchaseRepository";
import { IStockService } from "../../src/application/services/StockService";

jest.mock("../../src/config/redis", () => ({
  getRedisClient: jest.fn(),
}));

import { getRedisClient } from "../../src/config/redis";

function makeSaleRepo(sale: FlashSale): jest.Mocked<IFlashSaleRepository> {
  return {
    create: jest.fn().mockResolvedValue(sale),
    findById: jest.fn(),
    findLatest: jest.fn(),
    deleteAll: jest.fn().mockResolvedValue(undefined),
  };
}

function makePurchaseRepo(): jest.Mocked<IPurchaseRepository> {
  return {
    upsertConfirmed: jest.fn(),
    findByUserAndSale: jest.fn(),
    countConfirmedBySale: jest.fn(),
    deleteAll: jest.fn().mockResolvedValue(undefined),
  };
}

function makeStockService(totalStock = 100): jest.Mocked<IStockService> {
  return {
    initStock: jest.fn().mockResolvedValue(undefined),
    getStock: jest.fn().mockResolvedValue(totalStock),
    reserve: jest.fn(),
    rollback: jest.fn(),
    cacheStatus: jest.fn(),
    getCachedStatus: jest.fn(),
    hasUserLock: jest.fn(),
  };
}

describe("SeedFlashSale use case", () => {
  const now = Date.now();
  const input = {
    productName: "Limited Widget",
    totalStock: 100,
    startTime: new Date(now - 1000),
    endTime: new Date(now + 60_000),
  };

  it("creates a flash sale and initializes stock", async () => {
    const sale = new FlashSale({
      id: "sale1",
      productName: "Limited Widget",
      totalStock: 100,
      startTime: input.startTime,
      endTime: input.endTime,
      createdAt: new Date(now),
    });

    const redisMock = {
      keys: jest.fn().mockResolvedValue([]),
      del: jest.fn(),
    };
    (getRedisClient as jest.Mock).mockReturnValue(redisMock);

    const flashSaleRepo = makeSaleRepo(sale);
    const purchaseRepo = makePurchaseRepo();
    const stockService = makeStockService();
    const useCase = new SeedFlashSale(
      flashSaleRepo,
      purchaseRepo,
      stockService,
    );

    const result = await useCase.execute(input);

    expect(flashSaleRepo.deleteAll).toHaveBeenCalled();
    expect(purchaseRepo.deleteAll).toHaveBeenCalled();
    expect(flashSaleRepo.create).toHaveBeenCalledWith(input);
    expect(stockService.initStock).toHaveBeenCalledWith("sale1", 100);
    expect(result.id).toBe("sale1");
  });

  it("clears stale Redis keys before creating the sale", async () => {
    const sale = new FlashSale({
      id: "sale2",
      productName: "Widget",
      totalStock: 50,
      startTime: input.startTime,
      endTime: input.endTime,
      createdAt: new Date(now),
    });

    const staleKeys = ["flash:old:stock", "purchase:result:u1:old"];
    const redisMock = {
      keys: jest.fn().mockResolvedValue(staleKeys),
      del: jest.fn().mockResolvedValue(2),
    };
    (getRedisClient as jest.Mock).mockReturnValue(redisMock);

    const flashSaleRepo = makeSaleRepo(sale);
    const purchaseRepo = makePurchaseRepo();
    const stockService = makeStockService(50);
    const useCase = new SeedFlashSale(
      flashSaleRepo,
      purchaseRepo,
      stockService,
    );

    await useCase.execute({ ...input, totalStock: 50 });

    expect(redisMock.del).toHaveBeenCalled();
  });

  it("does not call del when no stale keys exist", async () => {
    const sale = new FlashSale({
      id: "sale3",
      productName: "Widget",
      totalStock: 50,
      startTime: input.startTime,
      endTime: input.endTime,
      createdAt: new Date(now),
    });

    const redisMock = {
      keys: jest.fn().mockResolvedValue([]),
      del: jest.fn(),
    };
    (getRedisClient as jest.Mock).mockReturnValue(redisMock);

    const flashSaleRepo = makeSaleRepo(sale);
    const purchaseRepo = makePurchaseRepo();
    const stockService = makeStockService(50);
    const useCase = new SeedFlashSale(
      flashSaleRepo,
      purchaseRepo,
      stockService,
    );

    await useCase.execute({ ...input, totalStock: 50 });

    expect(redisMock.del).not.toHaveBeenCalled();
  });
});
