import { describe, it, expect, beforeEach, vi } from 'vitest';
import { EventService } from '../../src/services/event.service';
import type { IEventRepository, EventSearchFilters } from '../../src/repositories/interfaces';
import type { EventEntity } from '../../src/domain/types';
import { ConflictError, NotFoundError, ValidationError } from '../../src/domain/errors';

function createMockEventRepo(): IEventRepository {
  const events: EventEntity[] = [];
  return {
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
    findUpcoming: vi.fn(async (nowIso, includePast = false) =>
      events
        .filter((e) => (includePast ? true : e.dateTime > nowIso))
        .sort((a, b) => a.dateTime.localeCompare(b.dateTime))
    ),
    search: vi.fn(async (filters: EventSearchFilters, nowIso: string) => {
      return events.filter((e) => {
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
    }),
    update: vi.fn(async (id, patch) => {
      const idx = events.findIndex((e) => e.id === id);
      if (idx === -1) return null;
      if (
        patch.eventCode &&
        events.some(
          (e) => e.id !== id && e.eventCode.toLowerCase() === patch.eventCode!.toLowerCase()
        )
      ) {
        throw new ConflictError(`Event code "${patch.eventCode}" already exists`);
      }
      events[idx] = { ...events[idx], ...patch, updatedAt: new Date().toISOString() };
      return events[idx];
    }),
    delete: vi.fn(async (id) => {
      const idx = events.findIndex((e) => e.id === id);
      if (idx === -1) return false;
      events.splice(idx, 1);
      return true;
    }),
  };
}

describe('EventService (Unit Tests)', () => {
  let repo: IEventRepository;
  let service: EventService;

  beforeEach(() => {
    repo = createMockEventRepo();
    service = new EventService(repo);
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
});
