import { IUserRepository } from '../../domain/repositories/IUserRepository';
import { User } from '../../domain/entities/User';
import { UserModel, UserDoc } from './models';

function toEntity(doc: UserDoc): User {
  return new User({
    id: doc._id.toString(),
    identifier: doc.identifier,
    createdAt: doc.createdAt,
  });
}

export class MongoUserRepository implements IUserRepository {
  async findOrCreate(identifier: string): Promise<User> {
    const doc = await UserModel.findOneAndUpdate(
      { identifier },
      { $setOnInsert: { identifier, createdAt: new Date() } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).exec();
    return toEntity(doc as UserDoc);
  }

  async findByIdentifier(identifier: string): Promise<User | null> {
    const doc = await UserModel.findOne({ identifier }).exec();
    return doc ? toEntity(doc) : null;
  }
}
