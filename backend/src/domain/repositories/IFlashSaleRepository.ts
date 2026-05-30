import { FlashSale } from '../entities/FlashSale';

export interface CreateFlashSaleInput {
  productName: string;
  totalStock: number;
  startTime: Date;
  endTime: Date;
}

export interface IFlashSaleRepository {
  create(input: CreateFlashSaleInput): Promise<FlashSale>;
  findById(id: string): Promise<FlashSale | null>;
  /** Returns the most recently created sale (single-sale system). */
  findLatest(): Promise<FlashSale | null>;
  deleteAll(): Promise<void>;
}
