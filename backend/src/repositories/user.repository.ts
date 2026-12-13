import type { DatabaseManager } from '../db/database';
import { ConflictError } from '../domain/errors';
import type { User } from '../domain/types';
import type {
  CreateUserInput,
  IUserRepository,
  UpdateUserProfileInput,
} from './interfaces';
import {
  isPgUniqueViolation,
  mapUserRow,
  USER_SELECT_COLUMNS,
  type UserRow,
} from './mappers';

export class PostgresUserRepository implements IUserRepository {
  constructor(private readonly dbManager: DatabaseManager) {}

  public async create(input: CreateUserInput): Promise<User> {
    const normalizedEmail = input.email.trim().toLowerCase();
    try {
      const result = await this.dbManager.query<UserRow>(
        `INSERT INTO users (id, name, email, password_hash, role)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING ${USER_SELECT_COLUMNS}`,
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
      `SELECT ${USER_SELECT_COLUMNS}
       FROM users
       WHERE LOWER(email) = LOWER($1)`,
      [email.trim()]
    );
    return result.rows[0] ? mapUserRow(result.rows[0]) : null;
  }

  public async findById(id: string): Promise<User | null> {
    const result = await this.dbManager.query<UserRow>(
      `SELECT ${USER_SELECT_COLUMNS}
       FROM users
       WHERE id = $1`,
      [id]
    );
    return result.rows[0] ? mapUserRow(result.rows[0]) : null;
  }

  public async updateProfile(
    id: string,
    patch: UpdateUserProfileInput
  ): Promise<User | null> {
    const assignments: string[] = [];
    const params: Array<string | boolean> = [];

    if (patch.name !== undefined) {
      params.push(patch.name.trim());
      assignments.push(`name = $${params.length}`);
    }
    if (patch.passwordHash !== undefined) {
      params.push(patch.passwordHash);
      assignments.push(`password_hash = $${params.length}`);
    }
    if (patch.isActive !== undefined) {
      params.push(patch.isActive);
      assignments.push(`is_active = $${params.length}`);
    }
    if (patch.incrementTokenVersion) {
      assignments.push(`token_version = token_version + 1`);
    }

    if (assignments.length === 0) {
      return this.findById(id);
    }

    assignments.push('updated_at = NOW()');
    params.push(id);
    const idParam = `$${params.length}`;

    const result = await this.dbManager.query<UserRow>(
      `UPDATE users
       SET ${assignments.join(', ')}
       WHERE id = ${idParam}
       RETURNING ${USER_SELECT_COLUMNS}`,
      params
    );
    return result.rows[0] ? mapUserRow(result.rows[0]) : null;
  }

  public async incrementTokenVersion(id: string): Promise<boolean> {
    const result = await this.dbManager.query(
      `UPDATE users
       SET token_version = token_version + 1, updated_at = NOW()
       WHERE id = $1`,
      [id]
    );
    return (result.rowCount ?? 0) > 0;
  }
}
