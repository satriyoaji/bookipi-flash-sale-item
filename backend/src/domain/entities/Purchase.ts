import { PurchaseStatus } from '../value-objects/PurchaseStatus';

export interface PurchaseProps {
  id: string;
  saleId: string;
  userId: string;
  status: PurchaseStatus;
  createdAt: Date;
  confirmedAt?: Date;
}

export class Purchase {
  readonly id: string;
  readonly saleId: string;
  readonly userId: string;
  status: PurchaseStatus;
  readonly createdAt: Date;
  confirmedAt?: Date;

  constructor(props: PurchaseProps) {
    this.id = props.id;
    this.saleId = props.saleId;
    this.userId = props.userId;
    this.status = props.status;
    this.createdAt = props.createdAt;
    this.confirmedAt = props.confirmedAt;
  }

  confirm(at: Date): void {
    this.status = PurchaseStatus.CONFIRMED;
    this.confirmedAt = at;
  }

  fail(): void {
    this.status = PurchaseStatus.FAILED;
  }
}
