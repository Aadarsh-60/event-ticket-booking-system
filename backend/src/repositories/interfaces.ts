import type {
  BookingEntity,
  BookingWithEvent,
  EventEntity,
  User,
  UserRole,
} from '../domain/types';

export interface CreateUserInput {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
}

export interface IUserRepository {
  create(input: CreateUserInput): User;
  findByEmail(email: string): User | null;
  findById(id: string): User | null;
}

export interface CreateEventInput {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
  ticketPrice: number;
  seatsAvailable: number;
}

export type UpdateEventInput = Partial<Omit<CreateEventInput, 'id'>>;

export interface EventSearchFilters {
  name?: string;
  venue?: string;
  category?: string;
  startDate?: string;
  endDate?: string;
  minPrice?: number;
  maxPrice?: number;
  includePast?: boolean;
}

export interface IEventRepository {
  create(input: CreateEventInput): EventEntity;
  findById(id: string): EventEntity | null;
  findByCode(eventCode: string): EventEntity | null;
  findUpcoming(nowIso: string, includePast?: boolean): EventEntity[];
  search(filters: EventSearchFilters, nowIso: string): EventEntity[];
  update(id: string, patch: UpdateEventInput): EventEntity | null;
  delete(id: string): boolean;
}

export interface BookTicketsInput {
  bookingId: string;
  userId: string;
  eventId: string;
  tickets: number;
  nowIso: string;
}

export interface BookingMutationResult {
  booking: BookingEntity;
  updatedEvent: EventEntity;
}

export interface IBookingRepository {
  bookTicketsAtomic(input: BookTicketsInput): BookingMutationResult;
  addSeatsAtomic(eventId: string, seats: number, nowIso: string): EventEntity;
  findByUserId(userId: string): BookingWithEvent[];
  cancelBookingAtomic(bookingId: string, userId: string, nowIso: string): BookingMutationResult;
}
