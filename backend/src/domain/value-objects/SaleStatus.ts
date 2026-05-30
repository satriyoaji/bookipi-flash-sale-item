export enum SaleStatus {
  UPCOMING = 'upcoming',
  ACTIVE = 'active',
  ENDED = 'ended',
  SOLD_OUT = 'sold_out',
}

export type SaleStatusValue = `${SaleStatus}`;
