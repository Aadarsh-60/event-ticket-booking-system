import type { User, UserRole } from '../domain/types';

export interface CreateUserInput {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
}

export interface IUserRepository {
  create(input: CreateUserInput): User;
  findByEmail(email: string): User | null;
  findById(id: string): User | null;
}
