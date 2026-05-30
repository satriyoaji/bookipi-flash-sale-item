import { env } from './config/env';
import { connectDatabase, disconnectDatabase } from './config/database';
import { createRedisClient, disconnectRedis } from './config/redis';
import { connectRabbitMQ, disconnectRabbitMQ } from './config/rabbitmq';
import { MongoPurchaseRepository } from './infrastructure/repositories/MongoPurchaseRepository';
import { RedisStockService } from './infrastructure/cache/RedisStockService';
import { PurchaseWorker } from './infrastructure/messaging/PurchaseWorker';
import { logger } from './shared/utils/logger';

async function main(): Promise<void> {
  createRedisClient();
  await connectDatabase();
  const channel = await connectRabbitMQ();

  const worker = new PurchaseWorker({
    channel,
    purchaseRepo: new MongoPurchaseRepository(),
    stockService: new RedisStockService(),
    prefetch: env.WORKER_CONCURRENCY,
  });

  await worker.start();
  logger.info({ concurrency: env.WORKER_CONCURRENCY }, 'Purchase worker started');

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'Shutting down worker');
    try {
      await disconnectRabbitMQ();
      await disconnectRedis();
      await disconnectDatabase();
    } catch (err) {
      logger.error({ err }, 'Error during worker shutdown');
    } finally {
      process.exit(0);
    }
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((err) => {
  logger.error({ err }, 'Fatal error during worker startup');
  process.exit(1);
});
