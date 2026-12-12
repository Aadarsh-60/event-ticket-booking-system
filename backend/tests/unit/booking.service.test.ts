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
    bookTicketsAtomic: vi.fn(({ bookingId, userId, eventId, tickets, nowIso }) => {
      const event = events.find((e) => e.id === eventId);
      if (!event) {
        throw new NotFoundError('Event not found');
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

    addSeatsAtomic: vi.fn((eventId, seats, nowIso) => {
      const event = events.find((e) => e.id === eventId);
      if (!event) {
        throw new NotFoundError('Event not found');
      }
      event.seatsAvailable += seats;
      event.updatedAt = nowIso;
      return { ...event };
    }),

    findByUserId: vi.fn((userId): BookingWithEvent[] => {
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

    cancelBookingAtomic: vi.fn((bookingId, userId, nowIso) => {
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
    seatsAvailable: 10,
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

  it('should create a booking, compute totalPrice snapshot, and decrement seatsAvailable', () => {
    const { booking, updatedEvent } = service.bookTickets('user-1', 'evt-future', 3);

    expect(booking.userId).toBe('user-1');
    expect(booking.eventId).toBe('evt-future');
    expect(booking.tickets).toBe(3);
    expect(booking.totalPrice).toBe(149.97);
    expect(booking.status).toBe('confirmed');
    expect(updatedEvent.seatsAvailable).toBe(7);

    // Even if event ticketPrice changes later, stored booking preserves original price snapshot
    store.events[0].ticketPrice = 80;
    const myBookings = service.getUserBookings('user-1');
    expect(myBookings[0].totalPrice).toBe(149.97);
  });

  it('should reject invalid ticket counts (0, negative, decimal) without altering seats', () => {
    expect(() => service.bookTickets('user-1', 'evt-future', 0)).toThrow(ValidationError);
    expect(() => service.bookTickets('user-1', 'evt-future', -2)).toThrow(ValidationError);
    expect(() => service.bookTickets('user-1', 'evt-future', 1.5)).toThrow(ValidationError);
    expect(store.events[0].seatsAvailable).toBe(10);
  });

  it('should reject booking more tickets than available and leave seats unchanged', () => {
    expect(() => service.bookTickets('user-1', 'evt-future', 11)).toThrow(ConflictError);
    expect(store.events[0].seatsAvailable).toBe(10);
  });

  it('should reject booking a past event', () => {
    expect(() => service.bookTickets('user-1', 'evt-past', 1)).toThrow(ValidationError);
  });

  it('should add seats to an event and reject invalid seat counts', () => {
    const updated = service.addSeats('evt-future', 25);
    expect(updated.seatsAvailable).toBe(35);

    expect(() => service.addSeats('evt-future', 0)).toThrow(ValidationError);
    expect(() => service.addSeats('evt-future', -5)).toThrow(ValidationError);
    expect(() => service.addSeats('evt-future', 2.5)).toThrow(ValidationError);
  });

  it('should allow owner to cancel before event starts, restore seats, and prevent double cancel or non-owner cancel', () => {
    const { booking } = service.bookTickets('user-1', 'evt-future', 4);
    expect(store.events[0].seatsAvailable).toBe(6);

    // Non-owner cannot cancel
    expect(() => service.cancelBooking(booking.id, 'user-2')).toThrow(ForbiddenError);
    expect(store.events[0].seatsAvailable).toBe(6);

    // Owner cancels successfully
    const cancelled = service.cancelBooking(booking.id, 'user-1');
    expect(cancelled.booking.status).toBe('cancelled');
    expect(cancelled.booking.cancelledAt).toBeTruthy();
    expect(cancelled.updatedEvent.seatsAvailable).toBe(10);

    // Cannot cancel twice
    expect(() => service.cancelBooking(booking.id, 'user-1')).toThrow(ConflictError);
    expect(store.events[0].seatsAvailable).toBe(10);
  });
});
