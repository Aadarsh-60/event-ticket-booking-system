import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BookingService } from '../../src/services/booking.service';
import type { IBookingRepository } from '../../src/repositories/interfaces';
import type { BookingEntity, BookingWithEvent, EventEntity } from '../../src/domain/types';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../src/domain/errors';

function createMockBookingRepo(seedEvents: EventEntity[]): {
  repo: IBookingRepository;
  events: EventEntity[];
  bookings: BookingEntity[];
} {
  const events = seedEvents.map((e) => ({ ...e }));
  const bookings: BookingEntity[] = [];

    const repo: IBookingRepository = {
    bookTicketsAtomic: vi.fn(async ({ bookingId, userId, eventId, tickets, nowIso }) => {
      const event = events.find((e) => e.id === eventId);
      if (!event) {
        throw new NotFoundError('Event not found');
      }
      if (event.status === 'cancelled') {
        throw new ConflictError('Cancelled events cannot be booked');
      }
      if (event.dateTime <= nowIso) {
        throw new ValidationError('Past or already-started events cannot be booked');
      }
      if (event.seatsAvailable < tickets) {
        throw new ConflictError('Insufficient seats available for this event');
      }

      const totalPrice = Number((event.ticketPrice * tickets).toFixed(2));
      event.seatsAvailable -= tickets;
      event.updatedAt = nowIso;

      const booking: BookingEntity = {
        id: bookingId,
        userId,
        eventId,
        tickets,
        totalPrice,
        status: 'confirmed',
        bookedAt: nowIso,
        cancelledAt: null,
      };
      bookings.push(booking);
      return { booking, updatedEvent: { ...event } };
    }),

    addSeatsAtomic: vi.fn(async (eventId, seats, nowIso) => {
      const event = events.find((e) => e.id === eventId);
      if (!event) {
        throw new NotFoundError('Event not found');
      }
      if (event.status === 'cancelled') {
        throw new ConflictError('Cannot add seats to a cancelled event');
      }
      event.totalSeats += seats;
      event.seatsAvailable += seats;
      event.updatedAt = nowIso;
      return { ...event };
    }),

    findByUserId: vi.fn(async (userId): Promise<BookingWithEvent[]> => {
      return bookings
        .filter((b) => b.userId === userId)
        .map((b) => {
          const ev = events.find((e) => e.id === b.eventId)!;
          return {
            ...b,
            event: {
              id: ev.id,
              eventCode: ev.eventCode,
              name: ev.name,
              venue: ev.venue,
              category: ev.category,
              dateTime: ev.dateTime,
              ticketPrice: ev.ticketPrice,
            },
          };
        });
    }),

    cancelBookingAtomic: vi.fn(async (bookingId, userId, nowIso) => {
      const booking = bookings.find((b) => b.id === bookingId);
      if (!booking) {
        throw new NotFoundError('Booking not found');
      }
      if (booking.userId !== userId) {
        throw new ForbiddenError('Only the user who made this booking can cancel it');
      }
      if (booking.status === 'cancelled') {
        throw new ConflictError('Booking has already been cancelled');
      }
      const event = events.find((e) => e.id === booking.eventId);
      if (!event) {
        throw new NotFoundError('Associated event not found');
      }
      if (event.dateTime <= nowIso) {
        throw new ValidationError('Cannot cancel a booking after the event has started');
      }

      booking.status = 'cancelled';
      booking.cancelledAt = nowIso;
      event.seatsAvailable += booking.tickets;
      event.updatedAt = nowIso;

      return { booking: { ...booking }, updatedEvent: { ...event } };
    }),
  };

  return { repo, events, bookings };
}

describe('BookingService (Unit Tests)', () => {
  const futureEvent: EventEntity = {
    id: 'evt-future',
    eventCode: 'FUT-1',
    name: 'Future Concert',
    venue: 'Dome',
    category: 'concert',
    dateTime: '2028-05-01T19:00:00.000Z',
    ticketPrice: 49.99,
    totalSeats: 10,
    seatsAvailable: 10,
    status: 'scheduled',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };

  const pastEvent: EventEntity = {
    ...futureEvent,
    id: 'evt-past',
    eventCode: 'PAST-1',
    name: 'Past Concert',
    dateTime: '2020-01-01T19:00:00.000Z',
  };

  let service: BookingService;
  let store: ReturnType<typeof createMockBookingRepo>;

  beforeEach(() => {
    store = createMockBookingRepo([futureEvent, pastEvent]);
    service = new BookingService(store.repo);
  });

  it('should create a booking, compute totalPrice snapshot, and decrement seatsAvailable', async () => {
    const { booking, updatedEvent } = await service.bookTickets('user-1', 'evt-future', 3);

    expect(booking.userId).toBe('user-1');
    expect(booking.eventId).toBe('evt-future');
    expect(booking.tickets).toBe(3);
    expect(booking.totalPrice).toBe(149.97);
    expect(booking.status).toBe('confirmed');
    expect(updatedEvent.seatsAvailable).toBe(7);

    store.events[0].ticketPrice = 80;
    const myBookings = await service.getUserBookings('user-1');
    expect(myBookings[0].totalPrice).toBe(149.97);
  });

  it('should reject invalid ticket counts (0, negative, decimal) without altering seats', async () => {
    await expect(service.bookTickets('user-1', 'evt-future', 0)).rejects.toThrow(ValidationError);
    await expect(service.bookTickets('user-1', 'evt-future', -2)).rejects.toThrow(ValidationError);
    await expect(service.bookTickets('user-1', 'evt-future', 1.5)).rejects.toThrow(ValidationError);
    expect(store.events[0].seatsAvailable).toBe(10);
  });

  it('should reject booking more tickets than available and leave seats unchanged', async () => {
    await expect(service.bookTickets('user-1', 'evt-future', 11)).rejects.toThrow(ConflictError);
    expect(store.events[0].seatsAvailable).toBe(10);
  });

  it('should reject booking a past event', async () => {
    await expect(service.bookTickets('user-1', 'evt-past', 1)).rejects.toThrow(ValidationError);
  });

  it('should add seats to an event and reject invalid seat counts', async () => {
    const updated = await service.addSeats('evt-future', 25);
    expect(updated.seatsAvailable).toBe(35);

    await expect(service.addSeats('evt-future', 0)).rejects.toThrow(ValidationError);
    await expect(service.addSeats('evt-future', -5)).rejects.toThrow(ValidationError);
    await expect(service.addSeats('evt-future', 2.5)).rejects.toThrow(ValidationError);
  });

  it('should allow owner to cancel before event starts, restore seats, and prevent double cancel or non-owner cancel', async () => {
    const { booking } = await service.bookTickets('user-1', 'evt-future', 4);
    expect(store.events[0].seatsAvailable).toBe(6);

    await expect(service.cancelBooking(booking.id, 'user-2')).rejects.toThrow(ForbiddenError);
    expect(store.events[0].seatsAvailable).toBe(6);

    const cancelled = await service.cancelBooking(booking.id, 'user-1');
    expect(cancelled.booking.status).toBe('cancelled');
    expect(cancelled.booking.cancelledAt).toBeTruthy();
    expect(cancelled.updatedEvent.seatsAvailable).toBe(10);

    await expect(service.cancelBooking(booking.id, 'user-1')).rejects.toThrow(ConflictError);
    expect(store.events[0].seatsAvailable).toBe(10);
  });

  it('should reject excessively large ticket quantities (> 50) and invalid Idempotency-Key', async () => {
    await expect(service.bookTickets('user-1', 'evt-future', 51)).rejects.toThrow(ValidationError);
    await expect(
      service.bookTickets('user-1', 'evt-future', 2, 'bad key with spaces!!')
    ).rejects.toThrow(ValidationError);
    expect(store.events[0].seatsAvailable).toBe(10);
  });
});
