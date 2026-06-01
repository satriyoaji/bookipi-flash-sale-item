import Fastify, { FastifyInstance, FastifyError } from "fastify";
import { v4 as uuidv4 } from "uuid";
import { env } from "./config/env";
import { Container, buildContainer } from "./container";
import { registerSecurity } from "./infrastructure/http/plugins/cors";
import { registerRateLimit } from "./infrastructure/http/plugins/rateLimit";
import { registerSwagger } from "./infrastructure/http/plugins/swagger";
import { healthRoutes } from "./infrastructure/http/routes/health.routes";
import { saleRoutes } from "./infrastructure/http/routes/sale.routes";
import { purchaseRoutes } from "./infrastructure/http/routes/purchase.routes";
import { adminRoutes } from "./infrastructure/http/routes/admin.routes";
import { AppError } from "./shared/errors/AppError";
import { RateLimitError, ValidationError } from "./shared/errors/HttpError";

export interface BuildAppOptions {
  container?: Container;
}

export async function buildApp(
  options: BuildAppOptions = {},
): Promise<FastifyInstance> {
  const container = options.container ?? buildContainer();

  const app = Fastify({
    logger: env.NODE_ENV !== "test",
    genReqId: () => uuidv4(),
    trustProxy: true,
    ajv: { customOptions: { removeAdditional: false, coerceTypes: true } },
  });

  // Plugins
  await registerSecurity(app);
  await registerRateLimit(app);
  await registerSwagger(app);

  // Global error handler — maps AppError + Fastify validation to JSON shape.
  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error instanceof AppError) {
      void reply.code(error.statusCode).send(error.toJSON());
      return;
    }

    // Fastify schema validation errors.
    if (error.validation) {
      const details = error.validation.map((v) => ({
        field: (v.instancePath || v.params?.missingProperty || "").toString(),
        message: v.message ?? "invalid",
      }));
      const ve = new ValidationError(details);
      void reply.code(ve.statusCode).send(ve.toJSON());
      return;
    }

    // Rate limit (429): @fastify/rate-limit throws the return value of
    // errorResponseBuilder. Catch it both by top-level statusCode and by the
    // nested shape that the old toJSON() path produced.
    if (
      error.statusCode === 429 ||
      ((error as unknown as Record<string, unknown>)?.["error"] &&
        (error as unknown as Record<string, Record<string, unknown>>)[
          "error"
        ]?.["statusCode"] === 429)
    ) {
      const rateLimitErr = new RateLimitError(10);
      void reply.code(429).send(rateLimitErr.toJSON());
      return;
    }

    request.log.error({ err: error }, "Unhandled error");
    void reply.code(500).send({
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred",
        statusCode: 500,
      },
    });
  });

  app.setNotFoundHandler((_req, reply) => {
    void reply.code(404).send({
      error: { code: "NOT_FOUND", message: "Route not found", statusCode: 404 },
    });
  });

  // Routes — all under /api/v1
  await app.register(
    async (api) => {
      await healthRoutes(api, container);
      await saleRoutes(api, container);
      await purchaseRoutes(api, container);
      await adminRoutes(api, container);
    },
    { prefix: "/api/v1" },
  );

  return app;
}
