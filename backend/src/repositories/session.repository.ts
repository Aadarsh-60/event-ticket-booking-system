import type { DatabaseManager } from '../db/database';
import type { RefreshSessionRecord } from '../domain/types';
import type {
  CreateRefreshSessionInput,
  ISessionRepository,
  RotateRefreshSessionInput,
  RotateRefreshSessionResult,
} from './interfaces';
import { toIso } from './mappers';

interface RefreshSessionRow {
  id: string;
  family_id: string;
  user_id: string;
  token_hash: string;
  expires_at: Date | string;
  revoked_at: Date | string | null;
  replaced_by_id: string | null;
  user_agent: string | null;
  ip_address: string | null;
  created_at: Date | string;
  last_used_at: Date | string;
}

const REFRESH_SESSION_COLUMNS = `
  id, family_id, user_id, token_hash, expires_at, revoked_at, replaced_by_id,
  user_agent, ip_address, created_at, last_used_at
`;

function mapRefreshSessionRow(row: RefreshSessionRow): RefreshSessionRecord {
  return {
    id: row.id,
    familyId: row.family_id,
    userId: row.user_id,
    tokenHash: row.token_hash,
    expiresAt: toIso(row.expires_at),
    revokedAt: row.revoked_at ? toIso(row.revoked_at) : null,
    replacedById: row.replaced_by_id ?? null,
    userAgent: row.user_agent ?? null,
    ipAddress: row.ip_address ?? null,
    createdAt: toIso(row.created_at),
    lastUsedAt: toIso(row.last_used_at),
  };
}

/**
 * PostgreSQL repository for hashed refresh tokens and session families.
 */
export class PostgresSessionRepository implements ISessionRepository {
  constructor(private readonly dbManager: DatabaseManager) {}

  public async createSession(input: CreateRefreshSessionInput): Promise<RefreshSessionRecord> {
    const result = await this.dbManager.query<RefreshSessionRow>(
      `INSERT INTO refresh_sessions (
         id, family_id, user_id, token_hash, expires_at, user_agent, ip_address, last_used_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       RETURNING ${REFRESH_SESSION_COLUMNS}`,
      [
        input.id,
        input.familyId,
        input.userId,
        input.tokenHash,
        input.expiresAt,
        input.userAgent ?? null,
        input.ipAddress ?? null,
      ]
    );
    return mapRefreshSessionRow(result.rows[0]);
  }

  public async rotateSession(
    input: RotateRefreshSessionInput
  ): Promise<RotateRefreshSessionResult> {
    return this.dbManager.runInTransaction(async (client) => {
      const existingResult = await client.query<RefreshSessionRow>(
        `SELECT ${REFRESH_SESSION_COLUMNS}
         FROM refresh_sessions
         WHERE token_hash = $1
         FOR UPDATE`,
        [input.tokenHash]
      );

      const existing = existingResult.rows[0];
      if (!existing) {
        return { status: 'not_found' };
      }

      if (existing.revoked_at !== null) {
        await client.query(
          `UPDATE refresh_sessions
           SET revoked_at = COALESCE(revoked_at, NOW()), last_used_at = NOW()
           WHERE family_id = $1`,
          [existing.family_id]
        );
        return {
          status: 'reused',
          familyId: existing.family_id,
          userId: existing.user_id,
        };
      }

      if (new Date(existing.expires_at).getTime() <= Date.now()) {
        await client.query(
          `UPDATE refresh_sessions
           SET revoked_at = NOW(), last_used_at = NOW()
           WHERE id = $1`,
          [existing.id]
        );
        return { status: 'expired', sessionId: existing.id };
      }

      await client.query(
        `UPDATE refresh_sessions
         SET revoked_at = NOW(), replaced_by_id = $2, last_used_at = NOW()
         WHERE id = $1`,
        [existing.id, input.newId]
      );

      const inserted = await client.query<RefreshSessionRow>(
        `INSERT INTO refresh_sessions (
           id, family_id, user_id, token_hash, expires_at, user_agent, ip_address, last_used_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
         RETURNING ${REFRESH_SESSION_COLUMNS}`,
        [
          input.newId,
          existing.family_id,
          existing.user_id,
          input.newTokenHash,
          input.newExpiresAt,
          input.userAgent ?? existing.user_agent ?? null,
          input.ipAddress ?? existing.ip_address ?? null,
        ]
      );

      return {
        status: 'rotated',
        session: mapRefreshSessionRow(inserted.rows[0]),
        previousFamilyId: existing.family_id,
      };
    });
  }

  public async isFamilyActive(familyId: string, userId: string): Promise<boolean> {
    const result = await this.dbManager.query<{ id: string }>(
      `SELECT id
       FROM refresh_sessions
       WHERE family_id = $1
         AND user_id = $2
         AND revoked_at IS NULL
         AND expires_at > NOW()
       LIMIT 1`,
      [familyId, userId]
    );
    return result.rows.length > 0;
  }

  public async revokeByTokenHash(tokenHash: string): Promise<string | null> {
    return this.dbManager.runInTransaction(async (client) => {
      const found = await client.query<{ family_id: string }>(
        `SELECT family_id
         FROM refresh_sessions
         WHERE token_hash = $1`,
        [tokenHash]
      );
      if (found.rows.length === 0) {
        return null;
      }

      const familyId = found.rows[0].family_id;
      await client.query(
        `UPDATE refresh_sessions
         SET revoked_at = COALESCE(revoked_at, NOW()), last_used_at = NOW()
         WHERE family_id = $1`,
        [familyId]
      );
      return familyId;
    });
  }

  public async revokeFamily(familyId: string): Promise<void> {
    await this.dbManager.query(
      `UPDATE refresh_sessions
       SET revoked_at = COALESCE(revoked_at, NOW()), last_used_at = NOW()
       WHERE family_id = $1`,
      [familyId]
    );
  }

  public async revokeAllForUser(userId: string): Promise<void> {
    await this.dbManager.query(
      `UPDATE refresh_sessions
       SET revoked_at = COALESCE(revoked_at, NOW()), last_used_at = NOW()
       WHERE user_id = $1 AND revoked_at IS NULL`,
      [userId]
    );
  }
}
