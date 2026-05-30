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

local already = redis.call('GET', user_key)
if already then
  return {0, 'already_purchased'}
end

local stock = redis.call('GET', stock_key)
if stock == false or tonumber(stock) == nil then
  return {0, 'no_stock_key'}
end
if tonumber(stock) <= 0 then
  return {0, 'sold_out'}
end

redis.call('DECR', stock_key)
redis.call('SET', user_key, sale_id, 'EX', ttl)
return {1, 'reserved'}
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
  ): Promise<[number, string]>;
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
