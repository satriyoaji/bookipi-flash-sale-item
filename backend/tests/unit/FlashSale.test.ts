import { FlashSale } from '../../src/domain/entities/FlashSale';
import { SaleStatus } from '../../src/domain/value-objects/SaleStatus';

function makeSale(startOffsetMs: number, endOffsetMs: number, totalStock = 100): FlashSale {
  const now = Date.now();
  return new FlashSale({
    id: 'sale1',
    productName: 'Test',
    totalStock,
    startTime: new Date(now + startOffsetMs),
    endTime: new Date(now + endOffsetMs),
    createdAt: new Date(now),
  });
}

describe('FlashSale entity', () => {
  const now = new Date();

  it('is upcoming before start time', () => {
    const sale = makeSale(60_000, 120_000);
    expect(sale.getStatus(now)).toBe(SaleStatus.UPCOMING);
    expect(sale.isUpcoming(now)).toBe(true);
  });

  it('is active within the window', () => {
    const sale = makeSale(-60_000, 60_000);
    expect(sale.getStatus(now)).toBe(SaleStatus.ACTIVE);
    expect(sale.isActive(now)).toBe(true);
  });

  it('is ended after end time', () => {
    const sale = makeSale(-120_000, -60_000);
    expect(sale.getStatus(now)).toBe(SaleStatus.ENDED);
    expect(sale.isEnded(now)).toBe(true);
  });

  it('reports sold_out when stock is 0 even within window', () => {
    const sale = makeSale(-60_000, 60_000);
    expect(sale.getStatus(now, 0)).toBe(SaleStatus.SOLD_OUT);
  });

  it('canPurchase only when active and stock remains', () => {
    const active = makeSale(-60_000, 60_000);
    expect(active.canPurchase(now, 5)).toBe(true);
    expect(active.canPurchase(now, 0)).toBe(false);

    const upcoming = makeSale(60_000, 120_000);
    expect(upcoming.canPurchase(now, 5)).toBe(false);
  });
});
