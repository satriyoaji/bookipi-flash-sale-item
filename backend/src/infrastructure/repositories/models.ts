import { Schema, model, Document, Types } from 'mongoose';

export interface FlashSaleDoc extends Document {
  _id: Types.ObjectId;
  productName: string;
  totalStock: number;
  startTime: Date;
  endTime: Date;
  createdAt: Date;
}

const flashSaleSchema = new Schema<FlashSaleDoc>(
  {
    productName: { type: String, required: true },
    totalStock: { type: Number, required: true, min: 1 },
    startTime: { type: Date, required: true },
    endTime: { type: Date, required: true },
    createdAt: { type: Date, default: () => new Date() },
  },
  { collection: 'flash_sales', versionKey: false },
);
flashSaleSchema.index({ startTime: 1, endTime: 1 });

export const FlashSaleModel = model<FlashSaleDoc>('FlashSale', flashSaleSchema);

export interface PurchaseDoc extends Document {
  _id: Types.ObjectId;
  saleId: Types.ObjectId;
  userId: string;
  status: 'pending' | 'confirmed' | 'failed';
  createdAt: Date;
  confirmedAt?: Date;
}

const purchaseSchema = new Schema<PurchaseDoc>(
  {
    saleId: { type: Schema.Types.ObjectId, required: true, ref: 'FlashSale' },
    userId: { type: String, required: true },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'failed'],
      required: true,
    },
    createdAt: { type: Date, default: () => new Date() },
    confirmedAt: { type: Date },
  },
  { collection: 'purchases', versionKey: false },
);
// Compound unique index — the DB-level safety net against oversell.
purchaseSchema.index({ saleId: 1, userId: 1 }, { unique: true });
purchaseSchema.index({ userId: 1 });
purchaseSchema.index({ saleId: 1, status: 1 });

export const PurchaseModel = model<PurchaseDoc>('Purchase', purchaseSchema);

export interface UserDoc extends Document {
  _id: Types.ObjectId;
  identifier: string;
  createdAt: Date;
}

const userSchema = new Schema<UserDoc>(
  {
    identifier: { type: String, required: true },
    createdAt: { type: Date, default: () => new Date() },
  },
  { collection: 'users', versionKey: false },
);
userSchema.index({ identifier: 1 }, { unique: true });

export const UserModel = model<UserDoc>('User', userSchema);
