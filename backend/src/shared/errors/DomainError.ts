import { AppError } from './AppError';

/**
 * Domain-level errors — violations of business rules.
 * These are thrown by use cases / domain logic and carry HTTP-mappable codes.
 */
export class DomainError extends AppError {}

export class SoldOutError extends DomainError {
  constructor() {
    super('SOLD_OUT', 'Item is sold out', 409);
  }
}

export class AlreadyPurchasedError extends DomainError {
  constructor() {
    super('ALREADY_PURCHASED', 'You have already secured this item', 409);
  }
}

export class SaleNotActiveError extends DomainError {
  constructor(status: string, extra?: Record<string, unknown>) {
    super('SALE_NOT_ACTIVE', `Sale is ${status}`, 409, { status, ...extra });
  }
}

export class NoActiveSaleError extends DomainError {
  constructor() {
    super('NO_ACTIVE_SALE', 'No flash sale found', 404);
  }
}

export class PurchaseFailedError extends DomainError {
  constructor(statusCode = 500, reason = 'PURCHASE_FAILED') {
    super('PURCHASE_FAILED', 'Purchase could not be completed', statusCode, {
      reason,
    });
  }
}

export class ServiceUnavailableError extends DomainError {
  constructor(message: string, details?: unknown) {
    super('SERVICE_UNAVAILABLE', message, 503, details);
  }
}

export class InvalidModeError extends DomainError {
  constructor() {
    super('INVALID_MODE', "mode must be 'sync' or 'async'", 400);
  }
}
