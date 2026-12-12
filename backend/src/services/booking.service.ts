import crypto from 'node:crypto';
import { ValidationError } from '../domain/errors';
import type { BookingWithEvent, EventEntity } from '../domain/types';
import type { BookingMutationResult, IBookingRepository } from '../repositories/interfaces';

function assertPositiveWholeNumber(value: number, fieldName: string): void {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new ValidationError(`${fieldName} must be a whole number of at least 1`);
  }
}

export class BookingService {
  constructor(private readonly bookingRepository: IBookingRepository) {}

  public bookTickets(userId: string, eventId: string, tickets: number): BookingMutationResult {
    assertPositiveWholeNumber(tickets, 'tickets');

    return this.bookingRepository.bookTicketsAtomic({
      bookingId: crypto.randomUUID(),
      userId,
      eventId,
      tickets,
      nowIso: new Date().toISOString(),
    });
  }

  public addSeats(eventId: string, seats: number): EventEntity {
    assertPositiveWholeNumber(seats, 'seats');
    return this.bookingRepository.addSeatsAtomic(eventId, seats, new Date().toISOString());
  }

  public getUserBookings(userId: string): BookingWithEvent[] {
    return this.bookingRepository.findByUserId(userId);
  }

  public cancelBooking(bookingId: string, userId: string): BookingMutationResult {
    return this.bookingRepository.cancelBookingAtomic(
      bookingId,
      userId,
      new Date().toISOString()
    );
  }
}
