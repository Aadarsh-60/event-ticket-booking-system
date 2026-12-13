import type { DatabaseManager } from '../db/database';
import { ConflictError } from '../domain/errors';
import type { EventEntity } from '../domain/types';
import type {
  CreateEventInput,
  EventSearchFilters,
  IEventRepository,
  UpdateEventInput,
} from './interfaces';
import {
  EVENT_SELECT_COLUMNS,
  isPgUniqueViolation,
  mapEventRow,
  type EventRow,
} from './mappers';

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

const EVENT_SELECT = `SELECT ${EVENT_SELECT_COLUMNS} FROM events`;

export class PostgresEventRepository implements IEventRepository {
  constructor(private readonly dbManager: DatabaseManager) {}

  public async create(input: CreateEventInput): Promise<EventEntity> {
    try {
      const result = await this.dbManager.query<EventRow>(
        `INSERT INTO events (id, event_code, name, venue, category, date_time, ticket_price, total_seats, seats_available, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING ${EVENT_SELECT_COLUMNS}`,
        [
          input.id,
          input.eventCode,
          input.name,
          input.venue,
          input.category,
          input.dateTime,
          input.ticketPrice,
          input.totalSeats,
          input.seatsAvailable,
          input.status ?? 'scheduled',
        ]
      );
      return mapEventRow(result.rows[0]);
    } catch (error: unknown) {
      if (isPgUniqueViolation(error)) {
        throw new ConflictError(`Event code "${input.eventCode}" already exists`);
      }
      throw error;
    }
  }

  public async findById(id: string): Promise<EventEntity | null> {
    const result = await this.dbManager.query<EventRow>(
      `${EVENT_SELECT} WHERE id = $1`,
      [id]
    );
    return result.rows[0] ? mapEventRow(result.rows[0]) : null;
  }

  public async findByCode(eventCode: string): Promise<EventEntity | null> {
    const result = await this.dbManager.query<EventRow>(
      `${EVENT_SELECT} WHERE LOWER(event_code) = LOWER($1)`,
      [eventCode.trim()]
    );
    return result.rows[0] ? mapEventRow(result.rows[0]) : null;
  }

  public async findUpcoming(nowIso: string, includePast = false): Promise<EventEntity[]> {
    const result = includePast
      ? await this.dbManager.query<EventRow>(`${EVENT_SELECT} ORDER BY date_time ASC`)
      : await this.dbManager.query<EventRow>(
          `${EVENT_SELECT} WHERE date_time > $1 ORDER BY date_time ASC`,
          [nowIso]
        );
    return result.rows.map(mapEventRow);
  }

  public async search(filters: EventSearchFilters, nowIso: string): Promise<EventEntity[]> {
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    const addParam = (value: string | number): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (!filters.includePast) {
      clauses.push(`date_time > ${addParam(nowIso)}`);
    }

    if (filters.name) {
      const p = addParam(`%${escapeLikePattern(filters.name)}%`);
      clauses.push(`name ILIKE ${p} ESCAPE '\\'`);
    }

    if (filters.venue) {
      const p = addParam(`%${escapeLikePattern(filters.venue)}%`);
      clauses.push(`venue ILIKE ${p} ESCAPE '\\'`);
    }

    if (filters.category) {
      clauses.push(`LOWER(category) = LOWER(${addParam(filters.category)})`);
    }

    if (filters.startDate) {
      clauses.push(`date_time >= ${addParam(filters.startDate)}`);
    }

    if (filters.endDate) {
      clauses.push(`date_time <= ${addParam(filters.endDate)}`);
    }

    if (filters.minPrice !== undefined) {
      clauses.push(`ticket_price >= ${addParam(filters.minPrice)}`);
    }

    if (filters.maxPrice !== undefined) {
      clauses.push(`ticket_price <= ${addParam(filters.maxPrice)}`);
    }

    const whereClause = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const result = await this.dbManager.query<EventRow>(
      `${EVENT_SELECT} ${whereClause} ORDER BY date_time ASC`,
      params
    );

    return result.rows.map(mapEventRow);
  }

  public async update(id: string, patch: UpdateEventInput): Promise<EventEntity | null> {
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
        params.push(value);
        assignments.push(`${column} = $${params.length}`);
      }
    }

    if (assignments.length === 0) {
      return this.findById(id);
    }

    assignments.push('updated_at = NOW()');
    params.push(id);
    const idParam = `$${params.length}`;

    try {
      const result = await this.dbManager.query<EventRow>(
        `UPDATE events
         SET ${assignments.join(', ')}
         WHERE id = ${idParam}
         RETURNING ${EVENT_SELECT_COLUMNS}`,
        params
      );
      return result.rows[0] ? mapEventRow(result.rows[0]) : null;
    } catch (error: unknown) {
      if (isPgUniqueViolation(error)) {
        throw new ConflictError(`Event code "${patch.eventCode}" already exists`);
      }
      throw error;
    }
  }

  public async delete(id: string): Promise<boolean> {
    const result = await this.dbManager.query(`DELETE FROM events WHERE id = $1`, [id]);
    return (result.rowCount ?? 0) > 0;
  }
}
