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
  toIso,
  type BookingRow,
  type EventRow,
} from './mappers';

interface BookingWithEventRow extends BookingRow {
  event_code: string;
  event_name: string;
  event_venue: string;
  event_category: string;
  event_date_time: Date | string;
  event_ticket_price: number | string;
}

export class PostgresBookingRepository implements IBookingRepository {
  constructor(private readonly dbManager: DatabaseManager) {}

  public async bookTicketsAtomic(input: BookTicketsInput): Promise<BookingMutationResult> {
    return this.dbManager.runInTransaction(async (client) => {
      // Acquire row-level lock on the event to serialize concurrent seat reservations.
      const eventQuery = await client.query<EventRow>(
        `SELECT ${EVENT_SELECT_COLUMNS}
         FROM events
         WHERE id = $1
         FOR UPDATE`,
        [input.eventId]
      );

      const eventRow = eventQuery.rows[0];
      if (!eventRow) {
        throw new NotFoundError('Event not found');
      }

      if (eventRow.status === 'cancelled') {
        throw new ConflictError('Cancelled events cannot be booked');
      }

      if (toIso(eventRow.date_time) <= input.nowIso) {
        throw new ValidationError('Past or already-started events cannot be booked');
      }

      const seatsAvailable = Number(eventRow.seats_available);
      if (seatsAvailable < input.tickets) {
        throw new ConflictError(
          `Insufficient seats available: requested ${input.tickets}, available ${seatsAvailable}`
        );
      }

      const updatedEventQuery = await client.query<EventRow>(
        `UPDATE events
         SET seats_available = seats_available - $1, updated_at = $2
         WHERE id = $3 AND seats_available >= $1
         RETURNING ${EVENT_SELECT_COLUMNS}`,
        [input.tickets, input.nowIso, input.eventId]
      );

      if (updatedEventQuery.rows.length !== 1) {
        throw new ConflictError('Insufficient seats available for this event');
      }

      const totalPrice = Number((Number(eventRow.ticket_price) * input.tickets).toFixed(2));

      const bookingQuery = await client.query<BookingRow>(
        `INSERT INTO bookings (id, user_id, event_id, tickets, total_price, status, booked_at, cancelled_at)
         VALUES ($1, $2, $3, $4, $5, 'confirmed', $6, NULL)
         RETURNING id, user_id, event_id, tickets, total_price, status, booked_at, cancelled_at`,
        [input.bookingId, input.userId, input.eventId, input.tickets, totalPrice, input.nowIso]
      );

      return {
        booking: mapBookingRow(bookingQuery.rows[0]),
        updatedEvent: mapEventRow(updatedEventQuery.rows[0]),
      };
    });
  }

  public async addSeatsAtomic(
    eventId: string,
    seats: number,
    nowIso: string
  ): Promise<EventEntity> {
    return this.dbManager.runInTransaction(async (client) => {
      const result = await client.query<EventRow>(
        `UPDATE events
         SET total_seats = total_seats + $1,
             seats_available = seats_available + $1,
             updated_at = $2
         WHERE id = $3
         RETURNING ${EVENT_SELECT_COLUMNS}`,
        [seats, nowIso, eventId]
      );

      if (result.rows.length === 0) {
        throw new NotFoundError('Event not found');
      }

      return mapEventRow(result.rows[0]);
    });
  }

  public async findByUserId(userId: string): Promise<BookingWithEvent[]> {
    const result = await this.dbManager.query<BookingWithEventRow>(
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
       WHERE b.user_id = $1
       ORDER BY b.booked_at DESC`,
      [userId]
    );

    return result.rows.map((row) => ({
      ...mapBookingRow(row),
      event: {
        id: row.event_id,
        eventCode: row.event_code,
        name: row.event_name,
        venue: row.event_venue,
        category: row.event_category,
        dateTime: toIso(row.event_date_time),
        ticketPrice: Number(row.event_ticket_price),
      },
    }));
  }

  public async cancelBookingAtomic(
    bookingId: string,
    userId: string,
    nowIso: string
  ): Promise<BookingMutationResult> {
    return this.dbManager.runInTransaction(async (client) => {
      // Lock the booking row first to serialize concurrent cancel requests on the same booking.
      const bookingQuery = await client.query<BookingRow>(
        `SELECT id, user_id, event_id, tickets, total_price, status, booked_at, cancelled_at
         FROM bookings
         WHERE id = $1
         FOR UPDATE`,
        [bookingId]
      );

      const bookingRow = bookingQuery.rows[0];
      if (!bookingRow) {
        throw new NotFoundError('Booking not found');
      }

      if (bookingRow.user_id !== userId) {
        throw new ForbiddenError('Only the user who made this booking can cancel it');
      }

      if (bookingRow.status === 'cancelled') {
        throw new ConflictError('Booking has already been cancelled');
      }

      const eventQuery = await client.query<EventRow>(
        `SELECT ${EVENT_SELECT_COLUMNS}
         FROM events
         WHERE id = $1
         FOR UPDATE`,
        [bookingRow.event_id]
      );

      const eventRow = eventQuery.rows[0];
      if (!eventRow) {
        throw new NotFoundError('Associated event not found');
      }

      if (toIso(eventRow.date_time) <= nowIso) {
        throw new ValidationError('Cannot cancel a booking after the event has started');
      }

      const updatedBookingQuery = await client.query<BookingRow>(
        `UPDATE bookings
         SET status = 'cancelled', cancelled_at = $1
         WHERE id = $2 AND status = 'confirmed'
         RETURNING id, user_id, event_id, tickets, total_price, status, booked_at, cancelled_at`,
        [nowIso, bookingId]
      );

      if (updatedBookingQuery.rows.length !== 1) {
        throw new ConflictError('Booking has already been cancelled');
      }

      const updatedEventQuery = await client.query<EventRow>(
        `UPDATE events
         SET seats_available = seats_available + $1, updated_at = $2
         WHERE id = $3
         RETURNING ${EVENT_SELECT_COLUMNS}`,
        [bookingRow.tickets, nowIso, bookingRow.event_id]
      );

      return {
        booking: mapBookingRow(updatedBookingQuery.rows[0]),
        updatedEvent: mapEventRow(updatedEventQuery.rows[0]),
      };
    });
  }
}
