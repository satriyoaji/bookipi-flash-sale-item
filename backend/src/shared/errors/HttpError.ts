import { AppError } from './AppError';

/**
 * HTTP-layer errors — protocol concerns rather than domain rules.
 */
export class HttpError extends AppError {}

export class ValidationError extends HttpError {
  constructor(details: unknown) {
    super('VALIDATION_ERROR', 'Request validation failed', 400, details);
  }
}

export class RateLimitError extends HttpError {
  constructor(retryAfter = 10) {
    super('RATE_LIMITED', 'Too many requests. Please wait before trying again.', 429, {
      retryAfter,
    });
  }
}

export class NotFoundError extends HttpError {
  constructor(message = 'Resource not found') {
    super('NOT_FOUND', message, 404);
  }
}
