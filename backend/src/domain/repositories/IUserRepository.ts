import { User } from '../entities/User';

export interface IUserRepository {
  findOrCreate(identifier: string): Promise<User>;
  findByIdentifier(identifier: string): Promise<User | null>;
}
