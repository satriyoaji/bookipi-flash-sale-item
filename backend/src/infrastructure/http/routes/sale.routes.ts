import { FastifyInstance } from 'fastify';
import { SaleController } from '../controllers/SaleController';
import { Container } from '../../../container';

export async function saleRoutes(
  app: FastifyInstance,
  container: Container,
): Promise<void> {
  const controller = new SaleController(container.getSaleStatus);

  app.get(
    '/sale/status',
    {
      schema: {
        tags: ['sale'],
        summary: 'Get current flash sale status and product info',
      },
    },
    controller.status,
  );
}
