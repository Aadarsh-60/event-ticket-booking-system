import { describe, it, expect, beforeEach, vi } from 'vitest';
import { EventService } from '../../src/services/event.service';
import type { IEventRepository, EventSearchFilters } from '../../src/repositories/interfaces';
import type { EventEntity } from '../../src/domain/types';
import { ConflictError, NotFoundError, ValidationError } from '../../src/domain/errors';

interface MockRepoHandle {
  repo: IEventRepository;
  setReservedSeats: (eventId: string, reserved: number) => void;
  setBookingCount: (eventId: string, count: number) => void;
}

function createMockEventRepo(): MockRepoHandle {
  const events: EventEntity[] = [];
  const reservedByEvent = new Map<string, number>();
  const bookingsByEvent = new Map<string, number>();

  const repo: IEventRepository = {
    create: vi.fn(async (input) => {
      if (events.some((e) => e.eventCode.toLowerCase() === input.eventCode.toLowerCase())) {
        throw new ConflictError(`Event code "${input.eventCode}" already exists`);
      }
      const now = new Date().toISOString();
      const created: EventEntity = {
        ...input,
        status: input.status ?? 'scheduled',
        createdAt: now,
        updatedAt: now,
      };
      events.push(created);
      return created;
    }),
    findById: vi.fn(async (id) => events.find((e) => e.id === id) ?? null),
    findByCode: vi.fn(
      async (code) => events.find((e) => e.eventCode.toLowerCase() === code.toLowerCase()) ?? null
    ),
    findUpcoming: vi.fn(async (nowIso, options = {}) => {
      const filtered = events
        .filter((e) => (options.includeCancelled ? true : e.status === 'scheduled'))
        .filter((e) => (options.includePast ? true : e.dateTime > nowIso))
        .sort((a, b) => a.dateTime.localeCompare(b.dateTime));
      return { events: filtered, total: filtered.length };
    }),
    search: vi.fn(async (filters: EventSearchFilters, nowIso: string) => {
      const filtered = events.filter((e) => {
        if (!filters.includeCancelled && e.status !== 'scheduled') return false;
        if (!filters.includePast && e.dateTime <= nowIso) return false;
        if (filters.name && !e.name.toLowerCase().includes(filters.name.toLowerCase())) return false;
        if (filters.venue && !e.venue.toLowerCase().includes(filters.venue.toLowerCase())) return false;
        if (filters.category && e.category.toLowerCase() !== filters.category.toLowerCase()) return false;
        if (filters.startDate && e.dateTime < filters.startDate) return false;
        if (filters.endDate && e.dateTime > filters.endDate) return false;
        if (filters.minPrice !== undefined && e.ticketPrice < filters.minPrice) return false;
        if (filters.maxPrice !== undefined && e.ticketPrice > filters.maxPrice) return false;
        return true;
      });
      return { events: filtered, total: filtered.length };
    }),
    updateAtomic: vi.fn(async (id, patch, nowIso) => {
      const idx = events.findIndex((e) => e.id === id);
      if (idx === -1) return null;
      const existing = events[idx];
      if (existing.status === 'cancelled') {
        throw new ConflictError('Cancelled events cannot be modified');
      }
      if (existing.dateTime <= nowIso) {
        throw new ConflictError('Past or already-started events cannot be modified');
      }
      if (
        patch.eventCode &&
        events.some(
          (e) => e.id !== id && e.eventCode.toLowerCase() === patch.eventCode!.toLowerCase()
        )
      ) {
        throw new ConflictError(`Event code "${patch.eventCode}" already exists`);
      }
      const reserved = reservedByEvent.get(id) ?? 0;
      let nextTotalSeats = existing.totalSeats;
      let nextSeatsAvailable = existing.seatsAvailable;
      if (patch.totalSeats !== undefined) {
        if (patch.totalSeats < reserved) {
          throw new ConflictError(
            `Cannot reduce event capacity (${patch.totalSeats}) below already reserved seats (${reserved})`
          );
        }
        nextTotalSeats = patch.totalSeats;
        nextSeatsAvailable = patch.seatsAvailable ?? patch.totalSeats - reserved;
      } else if (patch.seatsAvailable !== undefined) {
        if (reserved === 0 && patch.seatsAvailable < 1) {
          throw new ValidationError('Event total capacity must be at least 1 seat');
        }
        nextSeatsAvailable = patch.seatsAvailable;
        nextTotalSeats = Math.max(reserved + patch.seatsAvailable, 1);
      }
      events[idx] = {
        ...existing,
        ...patch,
        totalSeats: nextTotalSeats,
        seatsAvailable: nextSeatsAvailable,
        updatedAt: nowIso,
      };
      return events[idx];
    }),
    cancelEventAtomic: vi.fn(async (id, nowIso) => {
      const idx = events.findIndex((e) => e.id === id);
      if (idx === -1) return null;
      if (events[idx].status === 'cancelled') {
        throw new ConflictError('Event has already been cancelled');
      }
      if (events[idx].dateTime <= nowIso) {
        throw new ValidationError('Past or already-started events cannot be cancelled');
      }
      events[idx] = {
        ...events[idx],
        status: 'cancelled',
        seatsAvailable: events[idx].totalSeats,
        updatedAt: nowIso,
      };
      return { event: events[idx], cancelledBookingsCount: reservedByEvent.get(id) ? 1 : 0 };
    }),
    deleteAtomic: vi.fn(async (id) => {
      const idx = events.findIndex((e) => e.id === id);
      if (idx === -1) return false;
      if ((bookingsByEvent.get(id) ?? 0) > 0 || (reservedByEvent.get(id) ?? 0) > 0) {
        throw new ConflictError('Cannot delete an event with existing bookings; cancel the event instead');
      }
      events.splice(idx, 1);
      return true;
    }),
  };

  return {
    repo,
    setReservedSeats: (id, reserved) => reservedByEvent.set(id, reserved),
    setBookingCount: (id, count) => bookingsByEvent.set(id, count),
  };
}

describe('EventService (Unit Tests)', () => {
  let handle: MockRepoHandle;
  let service: EventService;

  beforeEach(() => {
    handle = createMockEventRepo();
    service = new EventService(handle.repo);
  });

  it('should create an event with normalized eventCode, category, and UTC ISO dateTime', async () => {
    const created = await service.createEvent({
      eventCode: '  rock-2027  ',
      name: '  Rock Fest  ',
      venue: '  Madison Square Garden ',
      category: ' CONCERT ',
      dateTime: '2027-07-15T19:30:00.000Z',
      ticketPrice: 99.5,
      seatsAvailable: 500,
    });

    expect(created.eventCode).toBe('ROCK-2027');
    expect(created.name).toBe('Rock Fest');
    expect(created.venue).toBe('Madison Square Garden');
    expect(created.category).toBe('concert');
    expect(created.dateTime).toBe('2027-07-15T19:30:00.000Z');
  });

  it('should reject duplicate eventCode on create with ConflictError', async () => {
    await service.createEvent({
      eventCode: 'CONF-01',
      name: 'Tech Conf',
      venue: 'Hall A',
      category: 'conference',
      dateTime: '2027-08-01T09:00:00.000Z',
      ticketPrice: 150,
      seatsAvailable: 200,
    });

    await expect(
      service.createEvent({
        eventCode: 'conf-01',
        name: 'Another Conf',
        venue: 'Hall B',
        category: 'conference',
        dateTime: '2027-09-01T09:00:00.000Z',
        ticketPrice: 100,
        seatsAvailable: 100,
      })
    ).rejects.toThrow(ConflictError);
  });

  it('should allow updating an event while keeping its own eventCode, but reject collision with another event', async () => {
    const e1 = await service.createEvent({
      eventCode: 'EVT-1',
      name: 'Event One',
      venue: 'Venue 1',
      category: 'sports',
      dateTime: '2027-08-01T10:00:00.000Z',
      ticketPrice: 40,
      seatsAvailable: 100,
    });

    const e2 = await service.createEvent({
      eventCode: 'EVT-2',
      name: 'Event Two',
      venue: 'Venue 2',
      category: 'theatre',
      dateTime: '2027-08-02T10:00:00.000Z',
      ticketPrice: 60,
      seatsAvailable: 80,
    });

    const updated = await service.updateEvent(e1.id, { eventCode: 'evt-1', ticketPrice: 45 });
    expect(updated.ticketPrice).toBe(45);

    await expect(service.updateEvent(e1.id, { eventCode: e2.eventCode })).rejects.toThrow(
      ConflictError
    );
  });

  it('should throw NotFoundError when getting, updating, or deleting a missing event', async () => {
    await expect(service.getEventById('missing')).rejects.toThrow(NotFoundError);
    await expect(service.updateEvent('missing', { name: 'New Name' })).rejects.toThrow(
      NotFoundError
    );
    await expect(service.deleteEvent('missing')).rejects.toThrow(NotFoundError);
  });

  it('should reject invalid search ranges (minPrice > maxPrice or startDate > endDate)', async () => {
    await expect(service.searchEvents({ minPrice: 100, maxPrice: 50 })).rejects.toThrow(
      ValidationError
    );
    await expect(
      service.searchEvents({
        startDate: '2027-10-10T00:00:00.000Z',
        endDate: '2027-10-01T00:00:00.000Z',
      })
    ).rejects.toThrow(ValidationError);
  });

  it('should reject past-date creation, zero capacity creation, capacity reduction below reserved seats, and deleting booked events', async () => {
    await expect(
      service.createEvent({
        eventCode: 'PAST-1',
        name: 'Past Show',
        venue: 'Old Hall',
        category: 'concert',
        dateTime: '2020-01-01T19:00:00.000Z',
        ticketPrice: 50,
        seatsAvailable: 100,
      })
    ).rejects.toThrow(ValidationError);

    await expect(
      service.createEvent({
        eventCode: 'ZERO-1',
        name: 'Empty Room',
        venue: 'Hall',
        category: 'concert',
        dateTime: '2028-01-01T19:00:00.000Z',
        ticketPrice: 50,
        seatsAvailable: 0,
      })
    ).rejects.toThrow(ValidationError);

    const created = await service.createEvent({
      eventCode: 'CAP-1',
      name: 'Booked Show',
      venue: 'Main Arena',
      category: 'concert',
      dateTime: '2028-02-01T19:00:00.000Z',
      ticketPrice: 50,
      seatsAvailable: 50,
    });

    handle.setReservedSeats(created.id, 30);
    handle.setBookingCount(created.id, 2);

    await expect(service.updateEvent(created.id, { totalSeats: 20 })).rejects.toThrow(ConflictError);
    await expect(service.deleteEvent(created.id)).rejects.toThrow(ConflictError);

    const cancelled = await service.cancelEvent(created.id);
    expect(cancelled.event.status).toBe('cancelled');
    await expect(service.updateEvent(created.id, { name: 'Rename Cancelled' })).rejects.toThrow(
      ConflictError
    );
  });
});
