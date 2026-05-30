import { buildApp } from './app';
import { env } from './config/env';
import { connectDatabase, disconnectDatabase } from './config/database';
import { createRedisClient, disconnectRedis, getRedisClient } from './config/redis';
import { connectRabbitMQ, disconnectRabbitMQ } from './config/rabbitmq';
import { buildContainer } from './container';
import { logger } from './shared/utils/logger';

/**
 * Boot-time reconciliation (NFR 7.2): if a sale exists, ensure the Redis stock
 * counter is consistent with confirmed MongoDB purchases. Corrects drift left
 * by an API crash between the Redis reservation and the MongoDB write.
 */
async function reconcileStock(): Promise<void> {
  const container = buildContainer();
  const sale = await container.flashSaleRepo.findLatest();
  if (!sale) return;

  const redis = getRedisClient();
  const stockKey = `flash:${sale.id}:stock`;
  const currentStock = await redis.get(stockKey);
  if (currentStock === null) {
    // Stock key missing — rebuild from confirmed purchases.
    const confirmed = await container.purchaseRepo.countConfirmedBySale(sale.id);
    const remaining = Math.max(0, sale.totalStock - confirmed);
    await redis.set(stockKey, remaining.toString());
    logger.warn({ saleId: sale.id, remaining }, 'Rebuilt missing stock key on boot');
  }
}

async function main(): Promise<void> {
  createRedisClient();
  await connectDatabase();

  try {
    await connectRabbitMQ();
  } catch (err) {
    // RabbitMQ is optional for sync mode — log and continue.
    logger.warn({ err }, 'RabbitMQ unavailable at startup (sync mode still works)');
  }

  await reconcileStock();

  const app = await buildApp();
  await app.listen({ port: env.PORT, host: '0.0.0.0' });
  logger.info({ port: env.PORT, mode: env.PURCHASE_MODE }, 'API server listening');

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'Shutting down API server');
    try {
      await app.close();
      await disconnectRabbitMQ();
      await disconnectRedis();
      await disconnectDatabase();
    } catch (err) {
      logger.error({ err }, 'Error during shutdown');
    } finally {
      process.exit(0);
    }
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((err) => {
  logger.error({ err }, 'Fatal error during API startup');
  process.exit(1);
});
