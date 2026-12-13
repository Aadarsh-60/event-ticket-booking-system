import crypto from 'node:crypto';
import { ConflictError, NotFoundError, ValidationError } from '../domain/errors';
import type { EventEntity } from '../domain/types';
import type {
  EventCancelResult,
  EventQueryOptions,
  EventSearchFilters,
  IEventRepository,
  UpdateEventInput,
} from '../repositories/interfaces';

export interface CreateEventDto {
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
  ticketPrice: number;
  seatsAvailable: number;
}

export interface UpdateEventDto extends Partial<CreateEventDto> {
  totalSeats?: number;
}

export interface EventListPagination {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface EventListResult {
  events: EventEntity[];
  pagination: EventListPagination;
}

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function normalizeIsoTimestamp(raw: string, bound?: 'start' | 'end'): string {
  const trimmed = raw.trim();
  if (DATE_ONLY_PATTERN.test(trimmed)) {
    const suffix = bound === 'end' ? 'T23:59:59.999Z' : 'T00:00:00.000Z';
    return new Date(`${trimmed}${suffix}`).toISOString();
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new ValidationError(`Invalid date/time value: "${raw}"`);
  }
  return parsed.toISOString();
}

function buildPagination(total: number, page?: number, limit?: number): EventListPagination {
  const currentPage = page ?? 1;
  const pageSize = limit ?? Math.max(total, 1);
  return {
    total,
    page: currentPage,
    limit: pageSize,
    totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
  };
}

export class EventService {
  constructor(private readonly eventRepository: IEventRepository) {}

  public async createEvent(dto: CreateEventDto): Promise<EventEntity> {
    const nowIso = new Date().toISOString();
    const dateTime = normalizeIsoTimestamp(dto.dateTime);

    if (dateTime <= nowIso) {
      throw new ValidationError('Event dateTime must be in the future');
    }

    if (!Number.isInteger(dto.seatsAvailable) || dto.seatsAvailable < 1) {
      throw new ValidationError('seatsAvailable must be a whole number of at least 1');
    }

    const normalizedCode = dto.eventCode.trim().toUpperCase();
    const existing = await this.eventRepository.findByCode(normalizedCode);
    if (existing) {
      throw new ConflictError(`Event code "${normalizedCode}" already exists`);
    }

    return this.eventRepository.create({
      id: crypto.randomUUID(),
      eventCode: normalizedCode,
      name: dto.name.trim(),
      venue: dto.venue.trim(),
      category: dto.category.trim().toLowerCase(),
      dateTime,
      ticketPrice: Number(dto.ticketPrice.toFixed(2)),
      totalSeats: dto.seatsAvailable,
      seatsAvailable: dto.seatsAvailable,
      status: 'scheduled',
    });
  }

  public async getUpcomingEvents(options: EventQueryOptions = {}): Promise<EventListResult> {
    const { events, total } = await this.eventRepository.findUpcoming(
      new Date().toISOString(),
      options
    );
    return {
      events,
      pagination: buildPagination(total, options.page, options.limit),
    };
  }

  public async getEventById(id: string): Promise<EventEntity> {
    const event = await this.eventRepository.findById(id);
    if (!event) {
      throw new NotFoundError('Event not found');
    }
    return event;
  }

  public async searchEvents(filters: EventSearchFilters): Promise<EventListResult> {
    const normalized: EventSearchFilters = {
      name: filters.name?.trim() || undefined,
      venue: filters.venue?.trim() || undefined,
      category: filters.category?.trim().toLowerCase() || undefined,
      startDate: filters.startDate ? normalizeIsoTimestamp(filters.startDate, 'start') : undefined,
      endDate: filters.endDate ? normalizeIsoTimestamp(filters.endDate, 'end') : undefined,
      minPrice: filters.minPrice,
      maxPrice: filters.maxPrice,
      includePast: filters.includePast ?? false,
      includeCancelled: filters.includeCancelled ?? false,
      sortBy: filters.sortBy,
      sortOrder: filters.sortOrder,
      page: filters.page,
      limit: filters.limit,
    };

    if (
      normalized.minPrice !== undefined &&
      normalized.maxPrice !== undefined &&
      normalized.minPrice > normalized.maxPrice
    ) {
      throw new ValidationError('minPrice cannot exceed maxPrice');
    }

    if (normalized.startDate && normalized.endDate && normalized.startDate > normalized.endDate) {
      throw new ValidationError('startDate cannot be after endDate');
    }

    const { events, total } = await this.eventRepository.search(
      normalized,
      new Date().toISOString()
    );
    return {
      events,
      pagination: buildPagination(total, normalized.page, normalized.limit),
    };
  }

  public async updateEvent(id: string, dto: UpdateEventDto): Promise<EventEntity> {
    const nowIso = new Date().toISOString();
    const patch: UpdateEventInput = {};

    if (dto.eventCode !== undefined) {
      patch.eventCode = dto.eventCode.trim().toUpperCase();
    }
    if (dto.name !== undefined) patch.name = dto.name.trim();
    if (dto.venue !== undefined) patch.venue = dto.venue.trim();
    if (dto.category !== undefined) patch.category = dto.category.trim().toLowerCase();
    if (dto.dateTime !== undefined) {
      const normalizedDate = normalizeIsoTimestamp(dto.dateTime);
      if (normalizedDate <= nowIso) {
        throw new ValidationError('Event dateTime must be in the future');
      }
      patch.dateTime = normalizedDate;
    }
    if (dto.ticketPrice !== undefined) patch.ticketPrice = Number(dto.ticketPrice.toFixed(2));
    if (dto.totalSeats !== undefined) patch.totalSeats = dto.totalSeats;
    if (dto.seatsAvailable !== undefined) patch.seatsAvailable = dto.seatsAvailable;

    const updated = await this.eventRepository.updateAtomic(id, patch, nowIso);
    if (!updated) {
      throw new NotFoundError('Event not found');
    }
    return updated;
  }

  public async cancelEvent(id: string): Promise<EventCancelResult> {
    const result = await this.eventRepository.cancelEventAtomic(id, new Date().toISOString());
    if (!result) {
      throw new NotFoundError('Event not found');
    }
    return result;
  }

  public async deleteEvent(id: string): Promise<void> {
    const deleted = await this.eventRepository.deleteAtomic(id);
    if (!deleted) {
      throw new NotFoundError('Event not found');
    }
  }
}
