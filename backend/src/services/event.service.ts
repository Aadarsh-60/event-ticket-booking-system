import crypto from 'node:crypto';
import { ConflictError, NotFoundError, ValidationError } from '../domain/errors';
import type { EventEntity } from '../domain/types';
import type {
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

export type UpdateEventDto = Partial<CreateEventDto>;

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

export class EventService {
  constructor(private readonly eventRepository: IEventRepository) {}

  public async createEvent(dto: CreateEventDto): Promise<EventEntity> {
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
      dateTime: normalizeIsoTimestamp(dto.dateTime),
      ticketPrice: Number(dto.ticketPrice.toFixed(2)),
      totalSeats: dto.seatsAvailable,
      seatsAvailable: dto.seatsAvailable,
      status: 'scheduled',
    });
  }

  public async getUpcomingEvents(includePast = false): Promise<EventEntity[]> {
    return this.eventRepository.findUpcoming(new Date().toISOString(), includePast);
  }

  public async getEventById(id: string): Promise<EventEntity> {
    const event = await this.eventRepository.findById(id);
    if (!event) {
      throw new NotFoundError('Event not found');
    }
    return event;
  }

  public async searchEvents(filters: EventSearchFilters): Promise<EventEntity[]> {
    const normalized: EventSearchFilters = {
      name: filters.name?.trim() || undefined,
      venue: filters.venue?.trim() || undefined,
      category: filters.category?.trim().toLowerCase() || undefined,
      startDate: filters.startDate ? normalizeIsoTimestamp(filters.startDate, 'start') : undefined,
      endDate: filters.endDate ? normalizeIsoTimestamp(filters.endDate, 'end') : undefined,
      minPrice: filters.minPrice,
      maxPrice: filters.maxPrice,
      includePast: filters.includePast ?? false,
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

    return this.eventRepository.search(normalized, new Date().toISOString());
  }

  public async updateEvent(id: string, dto: UpdateEventDto): Promise<EventEntity> {
    const existing = await this.eventRepository.findById(id);
    if (!existing) {
      throw new NotFoundError('Event not found');
    }

    const patch: UpdateEventInput = {};

    if (dto.eventCode !== undefined) {
      const normalizedCode = dto.eventCode.trim().toUpperCase();
      const ownerOfCode = await this.eventRepository.findByCode(normalizedCode);
      if (ownerOfCode && ownerOfCode.id !== id) {
        throw new ConflictError(`Event code "${normalizedCode}" already exists`);
      }
      patch.eventCode = normalizedCode;
    }

    if (dto.name !== undefined) patch.name = dto.name.trim();
    if (dto.venue !== undefined) patch.venue = dto.venue.trim();
    if (dto.category !== undefined) patch.category = dto.category.trim().toLowerCase();
    if (dto.dateTime !== undefined) patch.dateTime = normalizeIsoTimestamp(dto.dateTime);
    if (dto.ticketPrice !== undefined) patch.ticketPrice = Number(dto.ticketPrice.toFixed(2));
    if (dto.seatsAvailable !== undefined) patch.seatsAvailable = dto.seatsAvailable;

    const updated = await this.eventRepository.update(id, patch);
    if (!updated) {
      throw new NotFoundError('Event not found');
    }
    return updated;
  }

  public async deleteEvent(id: string): Promise<void> {
    const deleted = await this.eventRepository.delete(id);
    if (!deleted) {
      throw new NotFoundError('Event not found');
    }
  }
}
