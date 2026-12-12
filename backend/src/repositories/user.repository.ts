import type Database from 'better-sqlite3';
import { ConflictError } from '../domain/errors';
import type { User, UserRole } from '../domain/types';
import type { CreateUserInput, IUserRepository } from './interfaces';

interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  created_at: string;
}

function mapUserRow(row: UserRow): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
    createdAt: row.created_at,
  };
}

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

function isSqliteUniqueError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE'
  );
}
