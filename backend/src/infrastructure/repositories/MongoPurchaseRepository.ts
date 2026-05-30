import { Types } from 'mongoose';
import {
  IPurchaseRepository,
  CreatePurchaseInput,
} from '../../domain/repositories/IPurchaseRepository';
import { Purchase } from '../../domain/entities/Purchase';
import { PurchaseStatus } from '../../domain/value-objects/PurchaseStatus';
import { PurchaseModel, PurchaseDoc } from './models';

function toEntity(doc: PurchaseDoc): Purchase {
  return new Purchase({
    id: doc._id.toString(),
    saleId: doc.saleId.toString(),
    userId: doc.userId,
    status: doc.status as PurchaseStatus,
    createdAt: doc.createdAt,
    confirmedAt: doc.confirmedAt,
  });
}

export class MongoPurchaseRepository implements IPurchaseRepository {
  async upsertConfirmed(input: CreatePurchaseInput): Promise<Purchase> {
    const saleObjectId = new Types.ObjectId(input.saleId);
    const confirmedAt = input.confirmedAt ?? new Date();

    // Idempotent upsert keyed by the compound unique index (saleId + userId).
    const doc = await PurchaseModel.findOneAndUpdate(
      { saleId: saleObjectId, userId: input.userId },
      {
        $setOnInsert: {
          saleId: saleObjectId,
          userId: input.userId,
          createdAt: new Date(),
        },
        $set: {
          status: input.status,
          confirmedAt,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).exec();

    return toEntity(doc as PurchaseDoc);
  }

  async findByUserAndSale(
    userId: string,
    saleId: string,
  ): Promise<Purchase | null> {
    if (!Types.ObjectId.isValid(saleId)) return null;
    const doc = await PurchaseModel.findOne({
      saleId: new Types.ObjectId(saleId),
      userId,
    }).exec();
    return doc ? toEntity(doc) : null;
  }

  async countConfirmedBySale(saleId: string): Promise<number> {
    if (!Types.ObjectId.isValid(saleId)) return 0;
    return PurchaseModel.countDocuments({
      saleId: new Types.ObjectId(saleId),
      status: PurchaseStatus.CONFIRMED,
    }).exec();
  }

  async deleteAll(): Promise<void> {
    await PurchaseModel.deleteMany({}).exec();
  }
}
