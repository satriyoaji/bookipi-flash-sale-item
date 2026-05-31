import { AppError } from '../../src/shared/errors/AppError';
import {
  DomainError,
  SoldOutError,
  AlreadyPurchasedError,
  SaleNotActiveError,
  NoActiveSaleError,
  PurchaseFailedError,
  ServiceUnavailableError,
  InvalidModeError,
} from '../../src/shared/errors/DomainError';
import {
  HttpError,
  ValidationError,
  RateLimitError,
  NotFoundError,
} from '../../src/shared/errors/HttpError';

describe('AppError', () => {
  it('stores code, message, statusCode and details', () => {
    const err = new AppError('MY_CODE', 'my message', 400, { field: 'x' });
    expect(err.code).toBe('MY_CODE');
    expect(err.message).toBe('my message');
    expect(err.statusCode).toBe(400);
    expect(err.details).toEqual({ field: 'x' });
    expect(err.name).toBe('AppError');
  });

  it('toJSON() includes details when present', () => {
    const err = new AppError('CODE', 'msg', 500, { info: 'data' });
    expect(err.toJSON()).toEqual({
      error: {
        code: 'CODE',
        message: 'msg',
        statusCode: 500,
        details: { info: 'data' },
      },
    });
  });

  it('toJSON() omits details when undefined', () => {
    const err = new AppError('CODE', 'msg', 404);
    const json = err.toJSON();
    expect(json.error).not.toHaveProperty('details');
    expect(json).toEqual({ error: { code: 'CODE', message: 'msg', statusCode: 404 } });
  });

  it('is instance of Error', () => {
    const err = new AppError('CODE', 'msg', 500);
    expect(err).toBeInstanceOf(Error);
  });
});

describe('DomainError subclasses', () => {
  it('SoldOutError has correct code and status', () => {
    const err = new SoldOutError();
    expect(err.code).toBe('SOLD_OUT');
    expect(err.statusCode).toBe(409);
    expect(err).toBeInstanceOf(DomainError);
    expect(err).toBeInstanceOf(AppError);
  });

  it('AlreadyPurchasedError has correct code and status', () => {
    const err = new AlreadyPurchasedError();
    expect(err.code).toBe('ALREADY_PURCHASED');
    expect(err.statusCode).toBe(409);
  });

  it('SaleNotActiveError includes status detail', () => {
    const err = new SaleNotActiveError('upcoming', { startTime: '2024-01-01T00:00:00Z' });
    expect(err.code).toBe('SALE_NOT_ACTIVE');
    expect(err.statusCode).toBe(409);
    expect((err.details as Record<string, unknown>).status).toBe('upcoming');
    expect((err.details as Record<string, unknown>).startTime).toBe('2024-01-01T00:00:00Z');
  });

  it('SaleNotActiveError works without extra details', () => {
    const err = new SaleNotActiveError('ended');
    expect((err.details as Record<string, unknown>).status).toBe('ended');
  });

  it('NoActiveSaleError has correct code and 404 status', () => {
    const err = new NoActiveSaleError();
    expect(err.code).toBe('NO_ACTIVE_SALE');
    expect(err.statusCode).toBe(404);
  });

  it('PurchaseFailedError defaults to 500 and PURCHASE_FAILED', () => {
    const err = new PurchaseFailedError();
    expect(err.code).toBe('PURCHASE_FAILED');
    expect(err.statusCode).toBe(500);
    expect((err.details as Record<string, unknown>).reason).toBe('PURCHASE_FAILED');
  });

  it('PurchaseFailedError accepts custom statusCode and reason', () => {
    const err = new PurchaseFailedError(503, 'QUEUE_UNAVAILABLE');
    expect(err.statusCode).toBe(503);
    expect((err.details as Record<string, unknown>).reason).toBe('QUEUE_UNAVAILABLE');
  });

  it('ServiceUnavailableError carries 503 status and details', () => {
    const err = new ServiceUnavailableError('down', { retry: true });
    expect(err.code).toBe('SERVICE_UNAVAILABLE');
    expect(err.statusCode).toBe(503);
    expect(err.details).toEqual({ retry: true });
  });

  it('ServiceUnavailableError works without details', () => {
    const err = new ServiceUnavailableError('unavailable');
    expect(err.details).toBeUndefined();
  });

  it('InvalidModeError has 400 status', () => {
    const err = new InvalidModeError();
    expect(err.code).toBe('INVALID_MODE');
    expect(err.statusCode).toBe(400);
  });
});

describe('HttpError subclasses', () => {
  it('ValidationError has VALIDATION_ERROR code', () => {
    const err = new ValidationError({ field: 'userId' });
    expect(err.code).toBe('VALIDATION_ERROR');
    expect(err.statusCode).toBe(400);
    expect(err.details).toEqual({ field: 'userId' });
    expect(err).toBeInstanceOf(HttpError);
    expect(err).toBeInstanceOf(AppError);
  });

  it('RateLimitError defaults retryAfter to 10', () => {
    const err = new RateLimitError();
    expect(err.code).toBe('RATE_LIMITED');
    expect(err.statusCode).toBe(429);
    expect((err.details as Record<string, unknown>).retryAfter).toBe(10);
  });

  it('RateLimitError accepts custom retryAfter', () => {
    const err = new RateLimitError(30);
    expect((err.details as Record<string, unknown>).retryAfter).toBe(30);
  });

  it('NotFoundError defaults message', () => {
    const err = new NotFoundError();
    expect(err.code).toBe('NOT_FOUND');
    expect(err.statusCode).toBe(404);
    expect(err.message).toBe('Resource not found');
  });

  it('NotFoundError accepts custom message', () => {
    const err = new NotFoundError('Sale not found');
    expect(err.message).toBe('Sale not found');
  });
});
