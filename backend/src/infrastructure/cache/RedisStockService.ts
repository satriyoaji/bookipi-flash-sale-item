import { IStockService } from '../../application/services/StockService';
import { ReservationOutcome } from '../../shared/types';
import { getRedisClient, RedisClient } from '../../config/redis';
import { logger } from '../../shared/utils/logger';

const USER_LOCK_TTL_SECONDS = 86400; // 24h

export class RedisStockService implements IStockService {
  private readonly redis: RedisClient;

  constructor(redis?: RedisClient) {
    this.redis = redis ?? getRedisClient();
  }

  private stockKey(saleId: string): string {
    return `flash:${saleId}:stock`;
  }

  private userKey(saleId: string, userId: string): string {
    return `flash:${saleId}:user:${userId}`;
  }

  private statusKey(saleId: string): string {
    return `flash:${saleId}:status`;
  }

  async initStock(saleId: string, quantity: number): Promise<void> {
    const key = this.stockKey(saleId);
    await this.redis.set(key, quantity.toString());
    // Verify the write
    const verify = await this.redis.get(key);
    if (verify !== quantity.toString()) {
      throw new Error(`Stock initialization failed: expected ${quantity}, got ${verify}`);
    }
  }

  async getStock(saleId: string): Promise<number> {
    const val = await this.redis.get(this.stockKey(saleId));
    if (val === null) return 0;
    const n = parseInt(val, 10);
    return Number.isNaN(n) ? 0 : Math.max(0, n);
  }

  async reserve(saleId: string, userId: string): Promise<ReservationOutcome> {
    const stockKey = this.stockKey(saleId);
    const userKey = this.userKey(saleId, userId);
    const result = await this.redis.reservePurchase(
      stockKey,
      userKey,
      saleId,
      USER_LOCK_TTL_SECONDS,
    );
    // Lua script now returns [code, status, newStock]
    const [code, status, newStock] = result;
    logger.debug(
      { saleId, userId, stockKey, userKey, code, status, newStock },
      'Redis reserve result',
    );
    void code;
    void newStock;
    return status as ReservationOutcome;
  }

  async rollback(saleId: string, userId: string): Promise<void> {
    await this.redis.rollbackPurchase(
      this.stockKey(saleId),
      this.userKey(saleId, userId),
    );
  }

  async cacheStatus(
    saleId: string,
    status: string,
    ttlSeconds: number,
  ): Promise<void> {
    await this.redis.set(this.statusKey(saleId), status, 'EX', ttlSeconds);
  }

  async getCachedStatus(saleId: string): Promise<string | null> {
    return this.redis.get(this.statusKey(saleId));
  }

  async hasUserLock(saleId: string, userId: string): Promise<boolean> {
    const exists = await this.redis.exists(this.userKey(saleId, userId));
    return exists === 1;
  }
}
