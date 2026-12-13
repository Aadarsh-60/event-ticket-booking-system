import crypto from 'node:crypto';
import { ValidationError } from '../domain/errors';
import type { BookingWithEvent, EventEntity } from '../domain/types';
import type { BookingMutationResult, IBookingRepository } from '../repositories/interfaces';

export const MAX_TICKETS_PER_BOOKING = 50;
export const MAX_SEATS_PER_ADD = 100_000;
const IDEMPOTENCY_KEY_PATTERN = /^[a-zA-Z0-9._:-]{1,128}$/;

function assertWholeNumberInRange(
  value: number,
  fieldName: string,
  maxAllowed: number
): void {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new ValidationError(`${fieldName} must be a whole number of at least 1`);
  }
  if (value > maxAllowed) {
    throw new ValidationError(`${fieldName} cannot exceed ${maxAllowed}`);
  }
}

export class BookingService {
  constructor(private readonly bookingRepository: IBookingRepository) {}

  public async bookTickets(
    userId: string,
    eventId: string,
    tickets: number,
    idempotencyKey?: string
  ): Promise<BookingMutationResult> {
    assertWholeNumberInRange(tickets, 'tickets', MAX_TICKETS_PER_BOOKING);

    let normalizedKey: string | undefined;
    if (idempotencyKey !== undefined) {
      normalizedKey = idempotencyKey.trim();
      if (!IDEMPOTENCY_KEY_PATTERN.test(normalizedKey)) {
        throw new ValidationError(
          'Idempotency-Key must be 1-128 alphanumeric, hyphen, underscore, dot, or colon characters'
        );
      }
    }

    return this.bookingRepository.bookTicketsAtomic({
      bookingId: crypto.randomUUID(),
      userId,
      eventId,
      tickets,
      nowIso: new Date().toISOString(),
      idempotencyKey: normalizedKey,
    });
  }

  public async addSeats(eventId: string, seats: number): Promise<EventEntity> {
    assertWholeNumberInRange(seats, 'seats', MAX_SEATS_PER_ADD);
    return this.bookingRepository.addSeatsAtomic(eventId, seats, new Date().toISOString());
  }

  public async getUserBookings(userId: string): Promise<BookingWithEvent[]> {
    return this.bookingRepository.findByUserId(userId);
  }

  public async getUserBookingsPaginated(
    userId: string,
    options: { page?: number; limit?: number } = {}
  ): Promise<{
    bookings: BookingWithEvent[];
    pagination: { total: number; page: number; limit: number; totalPages: number };
  }> {
    const result = this.bookingRepository.findByUserIdPaginated
      ? await this.bookingRepository.findByUserIdPaginated(userId, options)
      : (() => {
          throw new Error('Pagination not implemented by repository');
        })();
    const page = options.page ?? 1;
    const limit = options.limit ?? Math.max(result.total, 1);
    return {
      bookings: result.bookings,
      pagination: {
        total: result.total,
        page,
        limit,
        totalPages: result.total === 0 ? 0 : Math.ceil(result.total / limit),
      },
    };
  }

  public async cancelBooking(bookingId: string, userId: string): Promise<BookingMutationResult> {
    return this.bookingRepository.cancelBookingAtomic(
      bookingId,
      userId,
      new Date().toISOString()
    );
  }
}
