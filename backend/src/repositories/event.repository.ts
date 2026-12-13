import type { DatabaseManager } from '../db/database';
import { ConflictError, ValidationError } from '../domain/errors';
import type { EventEntity } from '../domain/types';
import type {
  CreateEventInput,
  EventCancelResult,
  EventQueryOptions,
  EventSearchFilters,
  EventSortField,
  IEventRepository,
  PaginatedEventsResult,
  SortOrder,
  UpdateEventInput,
} from './interfaces';
import {
  EVENT_SELECT_COLUMNS,
  isPgUniqueViolation,
  mapEventRow,
  toIso,
  type EventRow,
} from './mappers';

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

const EVENT_SELECT = `SELECT ${EVENT_SELECT_COLUMNS} FROM events`;

const SORT_COLUMNS: Record<EventSortField, string> = {
  dateTime: 'date_time',
  ticketPrice: 'ticket_price',
  name: 'name',
  seatsAvailable: 'seats_available',
};

function buildOrderByClause(sortBy?: EventSortField, sortOrder?: SortOrder): string {
  const column = SORT_COLUMNS[sortBy ?? 'dateTime'] ?? 'date_time';
  const direction = sortOrder === 'desc' ? 'DESC' : 'ASC';
  return `ORDER BY ${column} ${direction}, date_time ASC`;
}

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

  public async findUpcoming(
    nowIso: string,
    options: EventQueryOptions = {}
  ): Promise<PaginatedEventsResult> {
    return this.search(options, nowIso);
  }

  public async search(filters: EventSearchFilters, nowIso: string): Promise<PaginatedEventsResult> {
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    const addParam = (value: string | number): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (!filters.includeCancelled) {
      clauses.push(`status = 'scheduled'`);
    }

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
    const orderBy = buildOrderByClause(filters.sortBy, filters.sortOrder);

    const hasPagination = filters.page !== undefined || filters.limit !== undefined;
    if (!hasPagination) {
      const result = await this.dbManager.query<EventRow>(
        `${EVENT_SELECT} ${whereClause} ${orderBy}`,
        params
      );
      const events = result.rows.map(mapEventRow);
      return { events, total: events.length };
    }

    const limit = filters.limit ?? 20;
    const page = filters.page ?? 1;
    const offset = (page - 1) * limit;

    const dataParams = [...params, limit, offset];
    const limitParam = `$${dataParams.length - 1}`;
    const offsetParam = `$${dataParams.length}`;

    const [countRes, rowsRes] = await Promise.all([
      this.dbManager.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total FROM events ${whereClause}`,
        params
      ),
      this.dbManager.query<EventRow>(
        `${EVENT_SELECT} ${whereClause} ${orderBy} LIMIT ${limitParam} OFFSET ${offsetParam}`,
        dataParams
      ),
    ]);

    return {
      events: rowsRes.rows.map(mapEventRow),
      total: Number(countRes.rows[0].total),
    };
  }

  public async updateAtomic(
    id: string,
    patch: UpdateEventInput,
    nowIso: string
  ): Promise<EventEntity | null> {
    return this.dbManager.runInTransaction(async (client) => {
      const existingRes = await client.query<EventRow>(
        `${EVENT_SELECT} WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        return null;
      }

      if (existing.status === 'cancelled') {
        throw new ConflictError('Cancelled events cannot be modified');
      }

      if (toIso(existing.date_time) <= nowIso) {
        throw new ConflictError('Past or already-started events cannot be modified');
      }

      const reservedRes = await client.query<{ reserved: string }>(
        `SELECT COALESCE(SUM(tickets) FILTER (WHERE status = 'confirmed'), 0)::text AS reserved
         FROM bookings
         WHERE event_id = $1`,
        [id]
      );
      const reservedSeats = Number(reservedRes.rows[0].reserved);

      let nextTotalSeats = Number(existing.total_seats);
      let nextSeatsAvailable = Number(existing.seats_available);

      if (patch.totalSeats !== undefined) {
        if (patch.totalSeats < reservedSeats) {
          throw new ConflictError(
            `Cannot reduce event capacity (${patch.totalSeats}) below already reserved seats (${reservedSeats})`
          );
        }
        nextTotalSeats = patch.totalSeats;
        nextSeatsAvailable =
          patch.seatsAvailable !== undefined ? patch.seatsAvailable : patch.totalSeats - reservedSeats;
        if (nextSeatsAvailable > nextTotalSeats) {
          throw new ValidationError('seatsAvailable cannot exceed totalSeats');
        }
      } else if (patch.seatsAvailable !== undefined) {
        if (patch.seatsAvailable < 0) {
          throw new ValidationError('seatsAvailable cannot be negative');
        }
        if (reservedSeats === 0 && patch.seatsAvailable < 1) {
          throw new ValidationError('Event total capacity must be at least 1 seat');
        }
        nextSeatsAvailable = patch.seatsAvailable;
        nextTotalSeats = reservedSeats + patch.seatsAvailable;
      }

      const assignments: string[] = [];
      const params: Array<string | number> = [];

      const pushColumn = (col: string, val: string | number) => {
        params.push(val);
        assignments.push(`${col} = $${params.length}`);
      };

      if (patch.eventCode !== undefined) pushColumn('event_code', patch.eventCode);
      if (patch.name !== undefined) pushColumn('name', patch.name);
      if (patch.venue !== undefined) pushColumn('venue', patch.venue);
      if (patch.category !== undefined) pushColumn('category', patch.category);
      if (patch.dateTime !== undefined) pushColumn('date_time', patch.dateTime);
      if (patch.ticketPrice !== undefined) pushColumn('ticket_price', patch.ticketPrice);
      if (patch.totalSeats !== undefined || patch.seatsAvailable !== undefined) {
        pushColumn('total_seats', nextTotalSeats);
        pushColumn('seats_available', nextSeatsAvailable);
      }

      if (assignments.length === 0) {
        return mapEventRow(existing);
      }

      pushColumn('updated_at', nowIso);
      params.push(id);
      const idParam = `$${params.length}`;

      try {
        const result = await client.query<EventRow>(
          `UPDATE events
           SET ${assignments.join(', ')}
           WHERE id = ${idParam}
           RETURNING ${EVENT_SELECT_COLUMNS}`,
          params
        );
        return mapEventRow(result.rows[0]);
      } catch (error: unknown) {
        if (isPgUniqueViolation(error)) {
          throw new ConflictError(`Event code "${patch.eventCode}" already exists`);
        }
        throw error;
      }
    });
  }

  public async cancelEventAtomic(id: string, nowIso: string): Promise<EventCancelResult | null> {
    return this.dbManager.runInTransaction(async (client) => {
      const existingRes = await client.query<EventRow>(
        `${EVENT_SELECT} WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        return null;
      }

      if (existing.status === 'cancelled') {
        throw new ConflictError('Event has already been cancelled');
      }

      if (toIso(existing.date_time) <= nowIso) {
        throw new ValidationError('Past or already-started events cannot be cancelled');
      }

      const cancelBookingsRes = await client.query(
        `UPDATE bookings
         SET status = 'cancelled', cancelled_at = $1
         WHERE event_id = $2 AND status = 'confirmed'`,
        [nowIso, id]
      );

      const updatedEventRes = await client.query<EventRow>(
        `UPDATE events
         SET status = 'cancelled',
             seats_available = total_seats,
             updated_at = $1
         WHERE id = $2
         RETURNING ${EVENT_SELECT_COLUMNS}`,
        [nowIso, id]
      );

      return {
        event: mapEventRow(updatedEventRes.rows[0]),
        cancelledBookingsCount: cancelBookingsRes.rowCount ?? 0,
      };
    });
  }

  public async deleteAtomic(id: string): Promise<boolean> {
    return this.dbManager.runInTransaction(async (client) => {
      const existingRes = await client.query<{ id: string }>(
        `SELECT id FROM events WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (existingRes.rows.length === 0) {
        return false;
      }

      const bookingRes = await client.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total FROM bookings WHERE event_id = $1`,
        [id]
      );
      if (Number(bookingRes.rows[0].total) > 0) {
        throw new ConflictError(
          'Cannot delete an event with existing bookings; cancel the event instead'
        );
      }

      const result = await client.query(`DELETE FROM events WHERE id = $1`, [id]);
      return (result.rowCount ?? 0) > 0;
    });
  }
}
