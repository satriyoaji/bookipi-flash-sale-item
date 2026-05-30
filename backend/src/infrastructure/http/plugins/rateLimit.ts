import { FastifyInstance } from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { env } from '../../../config/env';
import { getRedisClient } from '../../../config/redis';
import { RateLimitError } from '../../../shared/errors/HttpError';

export async function registerRateLimit(app: FastifyInstance): Promise<void> {
  await app.register(rateLimit, {
    global: false, // applied per-route via route config
    max: env.RATE_LIMIT_MAX,
    timeWindow: env.RATE_LIMIT_WINDOW_MS,
    redis: getRedisClient(),
    keyGenerator: (req) => req.ip,
    errorResponseBuilder: () => {
      const err = new RateLimitError(Math.ceil(env.RATE_LIMIT_WINDOW_MS / 1000));
      // Return the structured AppError shape directly.
      return err.toJSON() as unknown as Record<string, unknown>;
    },
  });
}
