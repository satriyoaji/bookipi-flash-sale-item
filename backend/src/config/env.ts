import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

loadDotenv();

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  WORKER_CONCURRENCY: z.coerce.number().int().positive().default(10),

  PURCHASE_MODE: z.enum(['sync', 'async']).default('sync'),

  MONGO_URI: z.string().min(1).default('mongodb://localhost:27017/flashsale'),
  MONGO_DB_NAME: z.string().min(1).default('flashsale'),

  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),

  RABBITMQ_URL: z
    .string()
    .min(1)
    .default('amqp://guest:guest@localhost:5672'),

  SALE_TOTAL_STOCK: z.coerce.number().int().positive().default(100),
  SALE_START_OFFSET_MINUTES: z.coerce.number().int().default(1),
  SALE_DURATION_MINUTES: z.coerce.number().int().positive().default(30),

  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(10000),

  CORS_ORIGIN: z.string().min(1).default('http://localhost:3030'),
});

export type Env = z.infer<typeof envSchema>;

function parseEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    // eslint-disable-next-line no-console
    console.error(
      '❌ Invalid environment variables:',
      JSON.stringify(parsed.error.flatten().fieldErrors, null, 2),
    );
    throw new Error('Invalid environment configuration');
  }
  return parsed.data;
}

export const env: Env = parseEnv();
