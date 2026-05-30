import { ReservationOutcome } from '../../shared/types';

/**
 * Abstraction over the Redis atomic stock operations.
 * Implemented by RedisStockService in the infrastructure layer.
 */
export interface IStockService {
  /** Initializes the stock counter for a sale (used on seed). */
  initStock(saleId: string, quantity: number): Promise<void>;

  /** Reads current stock remaining. Returns 0 if key missing. */
  getStock(saleId: string): Promise<number>;

  /**
   * Atomic reservation via Lua script — decrements stock and locks the user.
   * The single source of truth for oversell prevention.
   */
  reserve(saleId: string, userId: string): Promise<ReservationOutcome>;

  /**
   * Compensating rollback — restores stock and releases the user lock.
   * Used when a downstream write (Mongo / RabbitMQ) fails.
   */
  rollback(saleId: string, userId: string): Promise<void>;

  /** Caches the computed sale status string with a TTL. */
  cacheStatus(saleId: string, status: string, ttlSeconds: number): Promise<void>;

  /** Reads a cached sale status string, or null on cache miss. */
  getCachedStatus(saleId: string): Promise<string | null>;

  /** Whether the user already holds a purchase lock for this sale. */
  hasUserLock(saleId: string, userId: string): Promise<boolean>;
}
