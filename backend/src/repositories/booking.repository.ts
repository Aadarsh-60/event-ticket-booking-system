import type { DatabaseManager } from '../db/database';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../domain/errors';
import type { BookingWithEvent, EventEntity } from '../domain/types';
import type {
  BookingMutationResult,
  BookTicketsInput,
  IBookingRepository,
} from './interfaces';
import {
  EVENT_SELECT_COLUMNS,
  mapBookingRow,
  mapEventRow,
  type BookingRow,
  type EventRow,
} from './mappers';

interface BookingWithEventRow extends BookingRow {
  event_code: string;
  event_name: string;
  event_venue: string;
  event_category: string;
  event_date_time: string;
  event_ticket_price: number;
}

export class SqliteBookingRepository implements IBookingRepository {
  constructor(private readonly dbManager: DatabaseManager) {}

  public bookTicketsAtomic(input: BookTicketsInput): BookingMutationResult {
    return this.dbManager.runInTransaction(() => {
      const db = this.dbManager.db;

      const eventRow = db
        .prepare(
          `SELECT ${EVENT_SELECT_COLUMNS}
           FROM events
           WHERE id = ?`
        )
        .get(input.eventId) as EventRow | undefined;

      if (!eventRow) {
        throw new NotFoundError('Event not found');
      }

      if (eventRow.date_time <= input.nowIso) {
        throw new ValidationError('Past or already-started events cannot be booked');
      }

      if (eventRow.seats_available < input.tickets) {
        throw new ConflictError(
          `Insufficient seats available: requested ${input.tickets}, available ${eventRow.seats_available}`
        );
      }

      const updateResult = db
        .prepare(
          `UPDATE events
           SET seats_available = seats_available - ?, updated_at = ?
           WHERE id = ? AND seats_available >= ?`
        )
        .run(input.tickets, input.nowIso, input.eventId, input.tickets);

      if (updateResult.changes !== 1) {
        throw new ConflictError('Insufficient seats available for this event');
      }

      const totalPrice = Number((eventRow.ticket_price * input.tickets).toFixed(2));

      db.prepare(
        `INSERT INTO bookings (id, user_id, event_id, tickets, total_price, status, booked_at, cancelled_at)
         VALUES (?, ?, ?, ?, ?, 'confirmed', ?, NULL)`
      ).run(input.bookingId, input.userId, input.eventId, input.tickets, totalPrice, input.nowIso);

      const bookingRow = db
        .prepare(
          `SELECT id, user_id, event_id, tickets, total_price, status, booked_at, cancelled_at
           FROM bookings
           WHERE id = ?`
        )
        .get(input.bookingId) as BookingRow;

      const updatedEventRow = db
        .prepare(
          `SELECT ${EVENT_SELECT_COLUMNS}
           FROM events
           WHERE id = ?`
        )
        .get(input.eventId) as EventRow;

      return {
        booking: mapBookingRow(bookingRow),
        updatedEvent: mapEventRow(updatedEventRow),
      };
    });
  }

  public addSeatsAtomic(eventId: string, seats: number, nowIso: string): EventEntity {
    return this.dbManager.runInTransaction(() => {
      const db = this.dbManager.db;
      const result = db
        .prepare(
          `UPDATE events
           SET seats_available = seats_available + ?, updated_at = ?
           WHERE id = ?`
        )
        .run(seats, nowIso, eventId);

      if (result.changes === 0) {
        throw new NotFoundError('Event not found');
      }

      const updatedRow = db
        .prepare(
          `SELECT ${EVENT_SELECT_COLUMNS}
           FROM events
           WHERE id = ?`
        )
        .get(eventId) as EventRow;

      return mapEventRow(updatedRow);
    });
  }

  public findByUserId(userId: string): BookingWithEvent[] {
    const rows = this.dbManager.db
      .prepare(
        `SELECT
           b.id,
           b.user_id,
           b.event_id,
           b.tickets,
           b.total_price,
           b.status,
           b.booked_at,
           b.cancelled_at,
           e.event_code AS event_code,
           e.name AS event_name,
           e.venue AS event_venue,
           e.category AS event_category,
           e.date_time AS event_date_time,
           e.ticket_price AS event_ticket_price
         FROM bookings b
         INNER JOIN events e ON e.id = b.event_id
         WHERE b.user_id = ?
         ORDER BY b.booked_at DESC`
      )
      .all(userId) as BookingWithEventRow[];

    return rows.map((row) => ({
      ...mapBookingRow(row),
      event: {
        id: row.event_id,
        eventCode: row.event_code,
        name: row.event_name,
        venue: row.event_venue,
        category: row.event_category,
        dateTime: row.event_date_time,
        ticketPrice: row.event_ticket_price,
      },
    }));
  }

  public cancelBookingAtomic(
    bookingId: string,
    userId: string,
    nowIso: string
  ): BookingMutationResult {
    return this.dbManager.runInTransaction(() => {
      const db = this.dbManager.db;

      const bookingRow = db
        .prepare(
          `SELECT id, user_id, event_id, tickets, total_price, status, booked_at, cancelled_at
           FROM bookings
           WHERE id = ?`
        )
        .get(bookingId) as BookingRow | undefined;

      if (!bookingRow) {
        throw new NotFoundError('Booking not found');
      }

      if (bookingRow.user_id !== userId) {
        throw new ForbiddenError('Only the user who made this booking can cancel it');
      }

      if (bookingRow.status === 'cancelled') {
        throw new ConflictError('Booking has already been cancelled');
      }

      const eventRow = db
        .prepare(
          `SELECT ${EVENT_SELECT_COLUMNS}
           FROM events
           WHERE id = ?`
        )
        .get(bookingRow.event_id) as EventRow | undefined;

      if (!eventRow) {
        throw new NotFoundError('Associated event not found');
      }

      if (eventRow.date_time <= nowIso) {
        throw new ValidationError('Cannot cancel a booking after the event has started');
      }

      const cancelUpdate = db
        .prepare(
          `UPDATE bookings
           SET status = 'cancelled', cancelled_at = ?
           WHERE id = ? AND status = 'confirmed'`
        )
        .run(nowIso, bookingId);

      if (cancelUpdate.changes !== 1) {
        throw new ConflictError('Booking has already been cancelled');
      }

      db.prepare(
        `UPDATE events
         SET seats_available = seats_available + ?, updated_at = ?
         WHERE id = ?`
      ).run(bookingRow.tickets, nowIso, bookingRow.event_id);

      const updatedBookingRow = db
        .prepare(
          `SELECT id, user_id, event_id, tickets, total_price, status, booked_at, cancelled_at
           FROM bookings
           WHERE id = ?`
        )
        .get(bookingId) as BookingRow;

      const updatedEventRow = db
        .prepare(
          `SELECT ${EVENT_SELECT_COLUMNS}
           FROM events
           WHERE id = ?`
        )
        .get(bookingRow.event_id) as EventRow;

      return {
        booking: mapBookingRow(updatedBookingRow),
        updatedEvent: mapEventRow(updatedEventRow),
      };
    });
  }
}
