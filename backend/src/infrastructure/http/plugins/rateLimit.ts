import { FastifyInstance } from "fastify";
import rateLimit from "@fastify/rate-limit";
import { env } from "../../../config/env";
import { getRedisClient } from "../../../config/redis";
import { RateLimitError } from "../../../shared/errors/HttpError";

export async function registerRateLimit(app: FastifyInstance): Promise<void> {
  // Rate limiting is disabled in the test environment to prevent interference
  // with integration tests that issue many concurrent requests.
  if (env.NODE_ENV === "test") {
    return;
  }

  await app.register(rateLimit, {
    global: false, // applied per-route via route config
    max: env.RATE_LIMIT_MAX,
    timeWindow: env.RATE_LIMIT_WINDOW_MS,
    redis: getRedisClient(),
    keyGenerator: (req) => req.ip,
    // Return the RateLimitError instance directly so that @fastify/rate-limit
    // throws a proper AppError — the global error handler then maps it to 429.
    errorResponseBuilder: () =>
      new RateLimitError(
        Math.ceil(env.RATE_LIMIT_WINDOW_MS / 1000),
      ) as unknown as Record<string, unknown>,
  });
}
