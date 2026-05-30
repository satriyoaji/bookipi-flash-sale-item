import { FastifyInstance } from 'fastify';
import { PurchaseController } from '../controllers/PurchaseController';
import {
  purchaseBodySchema,
  purchaseStatusQuerySchema,
} from '../schemas/purchase.schema';
import { Container } from '../../../container';
import { env } from '../../../config/env';

export async function purchaseRoutes(
  app: FastifyInstance,
  container: Container,
): Promise<void> {
  const controller = new PurchaseController(
    container.attemptPurchase,
    container.checkUserPurchase,
  );

  app.post(
    '/purchase',
    {
      schema: {
        tags: ['purchase'],
        summary: 'Attempt to purchase one item in the flash sale',
        body: purchaseBodySchema,
      },
      config: {
        // Per-route rate limit (purchase hot-path).
        rateLimit: {
          max: env.RATE_LIMIT_MAX,
          timeWindow: env.RATE_LIMIT_WINDOW_MS,
        },
      },
    },
    controller.create,
  );

  app.get(
    '/purchase/status',
    {
      schema: {
        tags: ['purchase'],
        summary: 'Check whether a user purchase was confirmed (polling)',
        querystring: purchaseStatusQuerySchema,
      },
    },
    controller.status,
  );
}
