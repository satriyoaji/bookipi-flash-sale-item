import { FastifyInstance } from 'fastify';
import { pingRedis } from '../../../config/redis';
import { pingDatabase } from '../../../config/database';
import { pingRabbitMQ } from '../../../config/rabbitmq';
import { Container } from '../../../container';

export async function healthRoutes(
  app: FastifyInstance,
  container: Container,
): Promise<void> {
  app.get('/health', async (_req, reply) => {
    const [redis, mongodb, rabbitmq] = await Promise.all([
      pingRedis(),
      pingDatabase(),
      pingRabbitMQ(),
    ]);
    const { mode } = await container.modeService.getModeWithSource();

    const allOk = redis && mongodb;
    await reply.code(allOk ? 200 : 503).send({
      status: allOk ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      uptime: Math.floor(process.uptime()),
      purchaseMode: mode,
      services: {
        redis: redis ? 'ok' : 'down',
        mongodb: mongodb ? 'ok' : 'down',
        rabbitmq: rabbitmq ? 'ok' : 'down',
      },
    });
  });
}
