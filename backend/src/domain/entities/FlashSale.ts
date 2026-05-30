import { SaleStatus } from '../value-objects/SaleStatus';

export interface FlashSaleProps {
  id: string;
  productName: string;
  totalStock: number;
  startTime: Date;
  endTime: Date;
  createdAt: Date;
}

/**
 * FlashSale domain entity — pure business logic, zero framework deps.
 * Time-based status is computed here; stock-based status (sold_out)
 * is layered on top using the live Redis stock count.
 */
export class FlashSale {
  readonly id: string;
  readonly productName: string;
  readonly totalStock: number;
  readonly startTime: Date;
  readonly endTime: Date;
  readonly createdAt: Date;

  constructor(props: FlashSaleProps) {
    this.id = props.id;
    this.productName = props.productName;
    this.totalStock = props.totalStock;
    this.startTime = props.startTime;
    this.endTime = props.endTime;
    this.createdAt = props.createdAt;
  }

  isUpcoming(now: Date): boolean {
    return now.getTime() < this.startTime.getTime();
  }

  isActive(now: Date): boolean {
    const t = now.getTime();
    return t >= this.startTime.getTime() && t <= this.endTime.getTime();
  }

  isEnded(now: Date): boolean {
    return now.getTime() > this.endTime.getTime();
  }

  /**
   * Computes the sale status. If stockRemaining is provided and is 0,
   * status is SOLD_OUT regardless of the time window (per spec).
   */
  getStatus(now: Date, stockRemaining?: number): SaleStatus {
    if (stockRemaining !== undefined && stockRemaining <= 0) {
      return SaleStatus.SOLD_OUT;
    }
    if (this.isUpcoming(now)) return SaleStatus.UPCOMING;
    if (this.isEnded(now)) return SaleStatus.ENDED;
    return SaleStatus.ACTIVE;
  }

  /**
   * Sale is purchasable only when within the time window AND has stock.
   */
  canPurchase(now: Date, stockRemaining: number): boolean {
    return this.isActive(now) && stockRemaining > 0;
  }
}
