import { MongoFlashSaleRepository } from './infrastructure/repositories/MongoFlashSaleRepository';
import { MongoPurchaseRepository } from './infrastructure/repositories/MongoPurchaseRepository';
import { MongoUserRepository } from './infrastructure/repositories/MongoUserRepository';
import { RedisStockService } from './infrastructure/cache/RedisStockService';
import { RedisPurchaseModeService } from './infrastructure/cache/RedisPurchaseModeService';
import { RabbitMQQueueService } from './infrastructure/messaging/RabbitMQQueueService';

import { AttemptPurchase } from './application/use-cases/AttemptPurchase';
import { GetSaleStatus } from './application/use-cases/GetSaleStatus';
import { CheckUserPurchase } from './application/use-cases/CheckUserPurchase';
import { SeedFlashSale } from './application/use-cases/SeedFlashSale';
import { StrategyDeps } from './application/factories/PurchaseStrategyFactory';

import { IFlashSaleRepository } from './domain/repositories/IFlashSaleRepository';
import { IPurchaseRepository } from './domain/repositories/IPurchaseRepository';
import { IUserRepository } from './domain/repositories/IUserRepository';
import { IStockService } from './application/services/StockService';
import { IQueueService } from './application/services/QueueService';
import { IPurchaseModeService } from './application/services/PurchaseModeService';

/**
 * Composition root. Wires concrete infrastructure adapters into the
 * application use cases. Built once and shared across requests.
 */
export interface Container {
  flashSaleRepo: IFlashSaleRepository;
  purchaseRepo: IPurchaseRepository;
  userRepo: IUserRepository;
  stockService: IStockService;
  queueService: IQueueService;
  modeService: IPurchaseModeService;
  attemptPurchase: AttemptPurchase;
  getSaleStatus: GetSaleStatus;
  checkUserPurchase: CheckUserPurchase;
  seedFlashSale: SeedFlashSale;
}

export function buildContainer(): Container {
  const flashSaleRepo = new MongoFlashSaleRepository();
  const purchaseRepo = new MongoPurchaseRepository();
  const userRepo = new MongoUserRepository();

  const stockService = new RedisStockService();
  const queueService = new RabbitMQQueueService();
  const modeService = new RedisPurchaseModeService();

  const strategyDeps: StrategyDeps = {
    purchaseRepo,
    stockService,
    queueService,
  };

  const attemptPurchase = new AttemptPurchase({
    flashSaleRepo,
    stockService,
    modeService,
    strategyDeps,
  });

  const getSaleStatus = new GetSaleStatus(flashSaleRepo, stockService);
  const checkUserPurchase = new CheckUserPurchase(purchaseRepo, stockService);
  const seedFlashSale = new SeedFlashSale(flashSaleRepo, purchaseRepo, stockService);

  return {
    flashSaleRepo,
    purchaseRepo,
    userRepo,
    stockService,
    queueService,
    modeService,
    attemptPurchase,
    getSaleStatus,
    checkUserPurchase,
    seedFlashSale,
  };
}
