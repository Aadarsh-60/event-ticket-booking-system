import type Database from 'better-sqlite3';
import { ConflictError } from '../domain/errors';
import type { EventEntity } from '../domain/types';
import type {
  CreateEventInput,
  EventSearchFilters,
  IEventRepository,
  UpdateEventInput,
} from './interfaces';

interface EventRow {
  id: string;
  event_code: string;
  name: string;
  venue: string;
  category: string;
  date_time: string;
  ticket_price: number;
  seats_available: number;
  created_at: string;
  updated_at: string;
}

function mapEventRow(row: EventRow): EventEntity {
  return {
    id: row.id,
    eventCode: row.event_code,
    name: row.name,
    venue: row.venue,
    category: row.category,
    dateTime: row.date_time,
    ticketPrice: row.ticket_price,
    seatsAvailable: row.seats_available,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function isSqliteUniqueError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE'
  );
}

const EVENT_SELECT = `
  SELECT id, event_code, name, venue, category, date_time, ticket_price, seats_available, created_at, updated_at
  FROM events
`;

export class SqliteEventRepository implements IEventRepository {
  constructor(private readonly db: Database.Database) {}

  public create(input: CreateEventInput): EventEntity {
    try {
      this.db
        .prepare(
          `INSERT INTO events (id, event_code, name, venue, category, date_time, ticket_price, seats_available)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.id,
          input.eventCode,
          input.name,
          input.venue,
          input.category,
          input.dateTime,
          input.ticketPrice,
          input.seatsAvailable
        );
    } catch (error: unknown) {
      if (isSqliteUniqueError(error)) {
        throw new ConflictError(`Event code "${input.eventCode}" already exists`);
      }
      throw error;
    }

    const created = this.findById(input.id);
    if (!created) {
      throw new Error('Failed to load newly created event');
    }
    return created;
  }

  public findById(id: string): EventEntity | null {
    const row = this.db.prepare(`${EVENT_SELECT} WHERE id = ?`).get(id) as EventRow | undefined;
    return row ? mapEventRow(row) : null;
  }

  public findByCode(eventCode: string): EventEntity | null {
    const row = this.db
      .prepare(`${EVENT_SELECT} WHERE event_code = ?`)
      .get(eventCode.trim()) as EventRow | undefined;
    return row ? mapEventRow(row) : null;
  }

  public findUpcoming(nowIso: string, includePast = false): EventEntity[] {
    const sql = includePast
      ? `${EVENT_SELECT} ORDER BY date_time ASC`
      : `${EVENT_SELECT} WHERE date_time > ? ORDER BY date_time ASC`;
    const rows = (
      includePast ? this.db.prepare(sql).all() : this.db.prepare(sql).all(nowIso)
    ) as EventRow[];
    return rows.map(mapEventRow);
  }

  public search(filters: EventSearchFilters, nowIso: string): EventEntity[] {
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (!filters.includePast) {
      clauses.push('date_time > ?');
      params.push(nowIso);
    }

    if (filters.name) {
      clauses.push(`LOWER(name) LIKE ? ESCAPE '\\'`);
      params.push(`%${escapeLikePattern(filters.name.toLowerCase())}%`);
    }

    if (filters.venue) {
      clauses.push(`LOWER(venue) LIKE ? ESCAPE '\\'`);
      params.push(`%${escapeLikePattern(filters.venue.toLowerCase())}%`);
    }

    if (filters.category) {
      clauses.push('LOWER(category) = LOWER(?)');
      params.push(filters.category);
    }

    if (filters.startDate) {
      clauses.push('date_time >= ?');
      params.push(filters.startDate);
    }

    if (filters.endDate) {
      clauses.push('date_time <= ?');
      params.push(filters.endDate);
    }

    if (filters.minPrice !== undefined) {
      clauses.push('ticket_price >= ?');
      params.push(filters.minPrice);
    }

    if (filters.maxPrice !== undefined) {
      clauses.push('ticket_price <= ?');
      params.push(filters.maxPrice);
    }

    const whereClause = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db
      .prepare(`${EVENT_SELECT} ${whereClause} ORDER BY date_time ASC`)
      .all(...params) as EventRow[];

    return rows.map(mapEventRow);
  }

  public update(id: string, patch: UpdateEventInput): EventEntity | null {
    const columnMap: Array<[keyof UpdateEventInput, string]> = [
      ['eventCode', 'event_code'],
      ['name', 'name'],
      ['venue', 'venue'],
      ['category', 'category'],
      ['dateTime', 'date_time'],
      ['ticketPrice', 'ticket_price'],
      ['seatsAvailable', 'seats_available'],
    ];

    const assignments: string[] = [];
    const params: Array<string | number> = [];

    for (const [key, column] of columnMap) {
      const value = patch[key];
      if (value !== undefined) {
        assignments.push(`${column} = ?`);
        params.push(value);
      }
    }

    if (assignments.length === 0) {
      return this.findById(id);
    }

    assignments.push(`updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`);
    params.push(id);

    try {
      const result = this.db
        .prepare(`UPDATE events SET ${assignments.join(', ')} WHERE id = ?`)
        .run(...params);
      if (result.changes === 0) {
        return null;
      }
    } catch (error: unknown) {
      if (isSqliteUniqueError(error)) {
        throw new ConflictError(`Event code "${patch.eventCode}" already exists`);
      }
      throw error;
    }

    return this.findById(id);
  }

  public delete(id: string): boolean {
    const result = this.db.prepare(`DELETE FROM events WHERE id = ?`).run(id);
    return result.changes > 0;
  }
}
