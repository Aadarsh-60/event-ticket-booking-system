import type {
  AdminDashboardData,
  BookingEntity,
  BookingWithEvent,
  EventEntity,
  EventStatus,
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

export interface UpdateUserProfileInput {
  name?: string;
  passwordHash?: string;
  incrementTokenVersion?: boolean;
  isActive?: boolean;
}

export interface IUserRepository {
  create(input: CreateUserInput): Promise<User>;
  findByEmail(email: string): Promise<User | null>;
  findById(id: string): Promise<User | null>;
  updateProfile(id: string, patch: UpdateUserProfileInput): Promise<User | null>;
  incrementTokenVersion(id: string): Promise<boolean>;
}

export interface CreateEventInput {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
  ticketPrice: number;
  totalSeats: number;
  seatsAvailable: number;
  status?: EventStatus;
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
  create(input: CreateEventInput): Promise<EventEntity>;
  findById(id: string): Promise<EventEntity | null>;
  findByCode(eventCode: string): Promise<EventEntity | null>;
  findUpcoming(nowIso: string, includePast?: boolean): Promise<EventEntity[]>;
  search(filters: EventSearchFilters, nowIso: string): Promise<EventEntity[]>;
  update(id: string, patch: UpdateEventInput): Promise<EventEntity | null>;
  delete(id: string): Promise<boolean>;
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
  bookTicketsAtomic(input: BookTicketsInput): Promise<BookingMutationResult>;
  addSeatsAtomic(eventId: string, seats: number, nowIso: string): Promise<EventEntity>;
  findByUserId(userId: string): Promise<BookingWithEvent[]>;
  cancelBookingAtomic(
    bookingId: string,
    userId: string,
    nowIso: string
  ): Promise<BookingMutationResult>;
}

export interface IAdminRepository {
  getDashboardData(nowIso: string): Promise<AdminDashboardData>;
}
