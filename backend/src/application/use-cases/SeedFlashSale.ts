import { IFlashSaleRepository } from "../../domain/repositories/IFlashSaleRepository";
import { IPurchaseRepository } from "../../domain/repositories/IPurchaseRepository";
import { IStockService } from "../services/StockService";
import { FlashSale } from "../../domain/entities/FlashSale";
import { getRedisClient } from "../../config/redis";
import { logger } from "../../shared/utils/logger";

export interface SeedFlashSaleInput {
  productName: string;
  totalStock: number;
  startTime: Date;
  endTime: Date;
}

/**
 * Creates (or resets) the flash sale. Clears prior sales, purchases, and any
 * stale Redis keys, then initializes the atomic stock counter in Redis.
 */
export class SeedFlashSale {
  constructor(
    private readonly flashSaleRepo: IFlashSaleRepository,
    private readonly purchaseRepo: IPurchaseRepository,
    private readonly stockService: IStockService,
  ) {}

  async execute(input: SeedFlashSaleInput): Promise<FlashSale> {
    // Reset prior state for a clean demo / re-run.
    await this.flashSaleRepo.deleteAll();
    await this.purchaseRepo.deleteAll();
    await this.clearStaleRedisKeys();

    const sale = await this.flashSaleRepo.create({
      productName: input.productName,
      totalStock: input.totalStock,
      startTime: input.startTime,
      endTime: input.endTime,
    });

    // Initialize stock in Redis immediately after sale creation
    await this.stockService.initStock(sale.id, input.totalStock);

    // Verify the stock was set correctly
    const verifyStock = await this.stockService.getStock(sale.id);
    if (verifyStock !== input.totalStock) {
      throw new Error(
        `Stock verification failed: expected ${input.totalStock}, got ${verifyStock}`,
      );
    }

    logger.info(
      { saleId: sale.id, totalStock: input.totalStock },
      "Flash sale seeded and stock initialized in Redis",
    );

    return sale;
  }

  private async clearStaleRedisKeys(): Promise<void> {
    const redis = getRedisClient();
    const patterns = ["flash:*", "purchase:result:*", "fastify-rate-limit-*"];
    for (const pattern of patterns) {
      const keys = await redis.keys(pattern);
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    }
  }
}
