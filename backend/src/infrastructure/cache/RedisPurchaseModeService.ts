import { IPurchaseModeService } from '../../application/services/PurchaseModeService';
import { PurchaseMode, PurchaseModeSource } from '../../shared/types';
import { getRedisClient, RedisClient } from '../../config/redis';
import { env } from '../../config/env';
import { logger } from '../../shared/utils/logger';

const MODE_KEY = 'system:purchase_mode';

/**
 * Reads/writes the purchase mode with a priority chain:
 *   1. Redis  system:purchase_mode  (runtime admin override, no TTL)
 *   2. ENV    PURCHASE_MODE         (startup default)
 *   3. 'sync'                       (hardcoded fallback)
 */
export class RedisPurchaseModeService implements IPurchaseModeService {
  private readonly redis: RedisClient;

  constructor(redis?: RedisClient) {
    this.redis = redis ?? getRedisClient();
  }

  async getMode(): Promise<PurchaseMode> {
    return (await this.getModeWithSource()).mode;
  }

  async getModeWithSource(): Promise<{
    mode: PurchaseMode;
    source: PurchaseModeSource;
  }> {
    try {
      const runtime = await this.redis.get(MODE_KEY);
      if (runtime === 'sync' || runtime === 'async') {
        return { mode: runtime, source: 'redis' };
      }
    } catch (err) {
      logger.warn({ err }, 'Failed to read purchase mode from Redis; falling back');
    }

    if (env.PURCHASE_MODE === 'async') return { mode: 'async', source: 'env' };
    if (env.PURCHASE_MODE === 'sync') return { mode: 'sync', source: 'env' };

    return { mode: 'sync', source: 'default' };
  }

  async setMode(mode: PurchaseMode): Promise<void> {
    // No TTL — persists across restarts until explicitly changed.
    await this.redis.set(MODE_KEY, mode);
    logger.info({ mode }, 'Purchase mode updated in Redis');
  }
}
