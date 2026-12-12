import type { DatabaseManager } from '../db/database';
import { ConflictError } from '../domain/errors';
import type { User } from '../domain/types';
import type { CreateUserInput, IUserRepository } from './interfaces';
import { isPgUniqueViolation, mapUserRow, type UserRow } from './mappers';

export class PostgresUserRepository implements IUserRepository {
  constructor(private readonly dbManager: DatabaseManager) {}

  public async create(input: CreateUserInput): Promise<User> {
    const normalizedEmail = input.email.trim().toLowerCase();
    try {
      const result = await this.dbManager.query<UserRow>(
        `INSERT INTO users (id, name, email, password_hash, role)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, name, email, password_hash, role, created_at`,
        [input.id, input.name.trim(), normalizedEmail, input.passwordHash, input.role]
      );
      return mapUserRow(result.rows[0]);
    } catch (error: unknown) {
      if (isPgUniqueViolation(error)) {
        throw new ConflictError('An account with this email already exists');
      }
      throw error;
    }
  }

  public async findByEmail(email: string): Promise<User | null> {
    const result = await this.dbManager.query<UserRow>(
      `SELECT id, name, email, password_hash, role, created_at
       FROM users
       WHERE LOWER(email) = LOWER($1)`,
      [email.trim()]
    );
    return result.rows[0] ? mapUserRow(result.rows[0]) : null;
  }

  public async findById(id: string): Promise<User | null> {
    const result = await this.dbManager.query<UserRow>(
      `SELECT id, name, email, password_hash, role, created_at
       FROM users
       WHERE id = $1`,
      [id]
    );
    return result.rows[0] ? mapUserRow(result.rows[0]) : null;
  }
}
