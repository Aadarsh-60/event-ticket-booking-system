import type {
  BookingEntity,
  BookingStatus,
  EventEntity,
  EventStatus,
  User,
  UserRole,
} from '../domain/types';

export interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  is_active: boolean;
  token_version: number;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface EventRow {
  id: string;
  event_code: string;
  name: string;
  venue: string;
  category: string;
  date_time: Date | string;
  ticket_price: number | string;
  total_seats: number;
  seats_available: number;
  status: EventStatus;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface BookingRow {
  id: string;
  user_id: string;
  event_id: string;
  tickets: number;
  total_price: number | string;
  status: BookingStatus;
  booked_at: Date | string;
  cancelled_at: Date | string | null;
}

export const USER_SELECT_COLUMNS = `
  id, name, email, password_hash, role, is_active, token_version, created_at, updated_at
`;

export const EVENT_SELECT_COLUMNS = `
  id, event_code, name, venue, category, date_time, ticket_price, total_seats, seats_available, status, created_at, updated_at
`;

export function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function mapUserRow(row: UserRow): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
    isActive: Boolean(row.is_active),
    tokenVersion: Number(row.token_version ?? 0),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at ?? row.created_at),
  };
}

export function mapEventRow(row: EventRow): EventEntity {
  return {
    id: row.id,
    eventCode: row.event_code,
    name: row.name,
    venue: row.venue,
    category: row.category,
    dateTime: toIso(row.date_time),
    ticketPrice: Number(row.ticket_price),
    totalSeats: Number(row.total_seats),
    seatsAvailable: Number(row.seats_available),
    status: row.status ?? 'scheduled',
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function mapBookingRow(row: BookingRow): BookingEntity {
  return {
    id: row.id,
    userId: row.user_id,
    eventId: row.event_id,
    tickets: Number(row.tickets),
    totalPrice: Number(row.total_price),
    status: row.status,
    bookedAt: toIso(row.booked_at),
    cancelledAt: row.cancelled_at ? toIso(row.cancelled_at) : null,
  };
}

export function isPgUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === '23505'
  );
}
