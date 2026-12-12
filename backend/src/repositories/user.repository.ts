import type Database from 'better-sqlite3';
import { ConflictError } from '../domain/errors';
import type { User } from '../domain/types';
import type { CreateUserInput, IUserRepository } from './interfaces';
import { isSqliteUniqueError, mapUserRow, type UserRow } from './mappers';

export class SqliteUserRepository implements IUserRepository {
  constructor(private readonly db: Database.Database) {}

  public create(input: CreateUserInput): User {
    const normalizedEmail = input.email.trim().toLowerCase();
    try {
      this.db
        .prepare(
          `INSERT INTO users (id, name, email, password_hash, role)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(input.id, input.name.trim(), normalizedEmail, input.passwordHash, input.role);
    } catch (error: unknown) {
      if (isSqliteUniqueError(error)) {
        throw new ConflictError('An account with this email already exists');
      }
      throw error;
    }

    const created = this.findById(input.id);
    if (!created) {
      throw new Error('Failed to load newly created user');
    }
    return created;
  }

  public findByEmail(email: string): User | null {
    const row = this.db
      .prepare(
        `SELECT id, name, email, password_hash, role, created_at
         FROM users
         WHERE email = ?`
      )
      .get(email.trim().toLowerCase()) as UserRow | undefined;

    return row ? mapUserRow(row) : null;
  }

  public findById(id: string): User | null {
    const row = this.db
      .prepare(
        `SELECT id, name, email, password_hash, role, created_at
         FROM users
         WHERE id = ?`
      )
      .get(id) as UserRow | undefined;

    return row ? mapUserRow(row) : null;
  }
}
