import { Purchase } from '../../src/domain/entities/Purchase';
import { User } from '../../src/domain/entities/User';
import { PurchaseStatus } from '../../src/domain/value-objects/PurchaseStatus';

describe('Purchase entity', () => {
  function makePurchase(status: PurchaseStatus = PurchaseStatus.PENDING): Purchase {
    return new Purchase({
      id: 'p1',
      saleId: 'sale1',
      userId: 'user1',
      status,
      createdAt: new Date('2024-01-01T10:00:00Z'),
    });
  }

  it('constructs with all required props', () => {
    const p = makePurchase();
    expect(p.id).toBe('p1');
    expect(p.saleId).toBe('sale1');
    expect(p.userId).toBe('user1');
    expect(p.status).toBe(PurchaseStatus.PENDING);
    expect(p.confirmedAt).toBeUndefined();
  });

  it('constructs with optional confirmedAt', () => {
    const confirmedAt = new Date('2024-01-01T10:05:00Z');
    const p = new Purchase({
      id: 'p2',
      saleId: 'sale1',
      userId: 'user1',
      status: PurchaseStatus.CONFIRMED,
      createdAt: new Date(),
      confirmedAt,
    });
    expect(p.confirmedAt).toBe(confirmedAt);
  });

  it('confirm() sets status to CONFIRMED and records confirmedAt', () => {
    const p = makePurchase();
    const at = new Date('2024-01-01T10:05:00Z');
    p.confirm(at);
    expect(p.status).toBe(PurchaseStatus.CONFIRMED);
    expect(p.confirmedAt).toBe(at);
  });

  it('fail() sets status to FAILED', () => {
    const p = makePurchase();
    p.fail();
    expect(p.status).toBe(PurchaseStatus.FAILED);
  });
});

describe('User entity', () => {
  it('constructs with all props', () => {
    const user = new User({
      id: 'u1',
      identifier: 'alice',
      createdAt: new Date('2024-01-01'),
    });
    expect(user.id).toBe('u1');
    expect(user.identifier).toBe('alice');
  });
});
