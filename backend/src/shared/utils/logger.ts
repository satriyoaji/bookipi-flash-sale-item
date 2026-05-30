import pino from 'pino';
import { env } from '../../config/env';

export const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : 'info',
  base: { service: 'flash-sale' },
  timestamp: pino.stdTimeFunctions.isoTime,
  // Redact request bodies — never log PII per NFR 7.4
  redact: {
    paths: ['req.body', 'body', 'password'],
    remove: true,
  },
  ...(env.NODE_ENV === 'development'
    ? {
        transport: {
          target: 'pino/file',
          options: { destination: 1 },
        },
      }
    : {}),
});

export type Logger = typeof logger;
