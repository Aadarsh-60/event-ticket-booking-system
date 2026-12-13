import type {
  AdminDashboardData,
  BookingEntity,
  BookingWithEvent,
  EventEntity,
  EventStatus,
  RefreshSessionRecord,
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

export type UpdateEventInput = Partial<Omit<CreateEventInput, 'id' | 'status'>>;

export type EventSortField = 'dateTime' | 'ticketPrice' | 'name' | 'seatsAvailable';
export type SortOrder = 'asc' | 'desc';

export interface EventQueryOptions {
  includePast?: boolean;
  includeCancelled?: boolean;
  sortBy?: EventSortField;
  sortOrder?: SortOrder;
  page?: number;
  limit?: number;
}

export interface EventSearchFilters extends EventQueryOptions {
  name?: string;
  venue?: string;
  category?: string;
  startDate?: string;
  endDate?: string;
  minPrice?: number;
  maxPrice?: number;
}

export interface PaginatedEventsResult {
  events: EventEntity[];
  total: number;
}

export interface EventCancelResult {
  event: EventEntity;
  cancelledBookingsCount: number;
}

export interface IEventRepository {
  create(input: CreateEventInput): Promise<EventEntity>;
  findById(id: string): Promise<EventEntity | null>;
  findByCode(eventCode: string): Promise<EventEntity | null>;
  findUpcoming(nowIso: string, options?: EventQueryOptions): Promise<PaginatedEventsResult>;
  search(filters: EventSearchFilters, nowIso: string): Promise<PaginatedEventsResult>;
  updateAtomic(id: string, patch: UpdateEventInput, nowIso: string): Promise<EventEntity | null>;
  cancelEventAtomic(id: string, nowIso: string): Promise<EventCancelResult | null>;
  deleteAtomic(id: string): Promise<boolean>;
}

export interface BookTicketsInput {
  bookingId: string;
  userId: string;
  eventId: string;
  tickets: number;
  nowIso: string;
  idempotencyKey?: string;
}

export interface BookingMutationResult {
  booking: BookingEntity;
  updatedEvent: EventEntity;
  replayed?: boolean;
}

export interface PaginatedBookingsResult {
  bookings: BookingWithEvent[];
  total: number;
}

export interface BookingPaginationOptions {
  page?: number;
  limit?: number;
}

export interface IBookingRepository {
  bookTicketsAtomic(input: BookTicketsInput): Promise<BookingMutationResult>;
  addSeatsAtomic(eventId: string, seats: number, nowIso: string): Promise<EventEntity>;
  findByUserId(userId: string): Promise<BookingWithEvent[]>;
  findByUserIdPaginated?(
    userId: string,
    options: BookingPaginationOptions
  ): Promise<PaginatedBookingsResult>;
  cancelBookingAtomic(
    bookingId: string,
    userId: string,
    nowIso: string
  ): Promise<BookingMutationResult>;
}

export interface IAdminRepository {
  getDashboardData(nowIso: string): Promise<AdminDashboardData>;
}

export interface CreateRefreshSessionInput {
  id: string;
  familyId: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  userAgent?: string | null;
  ipAddress?: string | null;
}

export interface RotateRefreshSessionInput {
  tokenHash: string;
  newId: string;
  newTokenHash: string;
  newExpiresAt: string;
  userAgent?: string | null;
  ipAddress?: string | null;
}

export type RotateRefreshSessionResult =
  | { status: 'rotated'; session: RefreshSessionRecord; previousFamilyId: string }
  | { status: 'not_found' }
  | { status: 'reused'; familyId: string; userId: string }
  | { status: 'expired'; sessionId: string };

export interface ISessionRepository {
  createSession(input: CreateRefreshSessionInput): Promise<RefreshSessionRecord>;
  rotateSession(input: RotateRefreshSessionInput): Promise<RotateRefreshSessionResult>;
  isFamilyActive(familyId: string, userId: string): Promise<boolean>;
  revokeByTokenHash(tokenHash: string): Promise<string | null>;
  revokeFamily(familyId: string): Promise<void>;
  revokeAllForUser(userId: string): Promise<void>;
}
