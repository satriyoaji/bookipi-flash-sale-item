import { FastifyInstance } from 'fastify';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';

export async function registerSwagger(app: FastifyInstance): Promise<void> {
  await app.register(swagger, {
    openapi: {
      info: {
        title: 'Flash Sale System API',
        description: 'High-throughput flash sale system — Fastify + Redis + RabbitMQ',
        version: '1.0.0',
      },
      servers: [{ url: '/api/v1' }],
      tags: [
        { name: 'sale', description: 'Sale status' },
        { name: 'purchase', description: 'Purchase operations' },
        { name: 'admin', description: 'Admin / demo operations' },
        { name: 'health', description: 'Health checks' },
      ],
    },
  });

  await app.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: { docExpansion: 'list', deepLinking: false },
  });
}
