import Redis from 'ioredis';
import { env } from './env';
import { logger } from '../shared/utils/logger';

/**
 * Atomic reservation Lua script — the core of correctness.
 * Redis executes Lua atomically, so no two concurrent requests can both
 * reserve the last unit of stock. Returns { code, status }.
 *
 * KEYS[1] = stock key      (flash:{saleId}:stock)
 * KEYS[2] = user lock key  (flash:{saleId}:user:{userId})
 * ARGV[1] = saleId
 * ARGV[2] = user lock TTL seconds
 */
export const RESERVE_LUA = `
local stock_key = KEYS[1]
local user_key  = KEYS[2]
local sale_id   = ARGV[1]
local ttl       = tonumber(ARGV[2])

-- Check if user already purchased
local already = redis.call('GET', user_key)
if already then
  return {0, 'already_purchased'}
end

-- Get current stock
local stock = redis.call('GET', stock_key)
if stock == false then
  return {0, 'no_stock_key'}
end

-- Parse stock as number
local stock_num = tonumber(stock)
if stock_num == nil then
  return {0, 'invalid_stock'}
end

-- Check if stock is available
if stock_num <= 0 then
  return {0, 'sold_out'}
end

-- Decrement stock atomically
local new_stock = redis.call('DECR', stock_key)

-- Set user lock
redis.call('SET', user_key, sale_id, 'EX', ttl)

-- Return success
return {1, 'reserved', new_stock}
`;

/**
 * Rollback Lua script — compensating transaction.
 * Restores stock and releases the user lock atomically.
 *
 * KEYS[1] = stock key
 * KEYS[2] = user lock key
 */
export const ROLLBACK_LUA = `
redis.call('INCR', KEYS[1])
redis.call('DEL', KEYS[2])
return 1
`;

export interface RedisClient extends Redis {
  reservePurchase(
    stockKey: string,
    userKey: string,
    saleId: string,
    ttlSeconds: string | number,
  ): Promise<[number, string, number]>;
  rollbackPurchase(stockKey: string, userKey: string): Promise<number>;
}

let client: RedisClient | null = null;

export function createRedisClient(): RedisClient {
  if (client) return client;

  const redis = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    lazyConnect: false,
  }) as RedisClient;

  redis.on('connect', () => logger.info('Redis connected'));
  redis.on('error', (err) => logger.error({ err }, 'Redis error'));

  redis.defineCommand('reservePurchase', {
    numberOfKeys: 2,
    lua: RESERVE_LUA,
  });
  redis.defineCommand('rollbackPurchase', {
    numberOfKeys: 2,
    lua: ROLLBACK_LUA,
  });

  client = redis;
  return redis;
}

export function getRedisClient(): RedisClient {
  if (!client) return createRedisClient();
  return client;
}

export async function pingRedis(): Promise<boolean> {
  try {
    const res = await getRedisClient().ping();
    return res === 'PONG';
  } catch {
    return false;
  }
}

export async function disconnectRedis(): Promise<void> {
  if (client) {
    await client.quit();
    client = null;
  }
}
