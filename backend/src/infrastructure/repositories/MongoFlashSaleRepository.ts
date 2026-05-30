import { Types } from 'mongoose';
import {
  IFlashSaleRepository,
  CreateFlashSaleInput,
} from '../../domain/repositories/IFlashSaleRepository';
import { FlashSale } from '../../domain/entities/FlashSale';
import { FlashSaleModel, FlashSaleDoc } from './models';

function toEntity(doc: FlashSaleDoc): FlashSale {
  return new FlashSale({
    id: doc._id.toString(),
    productName: doc.productName,
    totalStock: doc.totalStock,
    startTime: doc.startTime,
    endTime: doc.endTime,
    createdAt: doc.createdAt,
  });
}

export class MongoFlashSaleRepository implements IFlashSaleRepository {
  async create(input: CreateFlashSaleInput): Promise<FlashSale> {
    const doc = await FlashSaleModel.create(input);
    return toEntity(doc);
  }

  async findById(id: string): Promise<FlashSale | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    const doc = await FlashSaleModel.findById(id).exec();
    return doc ? toEntity(doc) : null;
  }

  async findLatest(): Promise<FlashSale | null> {
    const doc = await FlashSaleModel.findOne().sort({ createdAt: -1 }).exec();
    return doc ? toEntity(doc) : null;
  }

  async deleteAll(): Promise<void> {
    await FlashSaleModel.deleteMany({}).exec();
  }
}
