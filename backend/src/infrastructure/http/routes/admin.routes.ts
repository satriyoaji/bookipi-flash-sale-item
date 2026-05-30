import { FastifyInstance } from 'fastify';
import { AdminController } from '../controllers/AdminController';
import {
  createSaleBodySchema,
  purchaseModeBodySchema,
} from '../schemas/sale.schema';
import { Container } from '../../../container';

export async function adminRoutes(
  app: FastifyInstance,
  container: Container,
): Promise<void> {
  const controller = new AdminController(
    container.seedFlashSale,
    container.modeService,
  );

  app.post(
    '/admin/sale',
    {
      schema: {
        tags: ['admin'],
        summary: 'Create or reset the flash sale configuration',
        body: createSaleBodySchema,
      },
    },
    controller.createSale,
  );

  app.get(
    '/admin/purchase-mode',
    {
      schema: { tags: ['admin'], summary: 'Inspect the active purchase mode' },
    },
    controller.getPurchaseMode,
  );

  app.post(
    '/admin/purchase-mode',
    {
      schema: {
        tags: ['admin'],
        summary: 'Switch purchase processing mode at runtime',
        body: purchaseModeBodySchema,
      },
    },
    controller.setPurchaseMode,
  );
}
