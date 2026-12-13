export type UserRole = 'user' | 'admin';

export type EventStatus = 'scheduled' | 'cancelled';

export type BookingStatus = 'confirmed' | 'cancelled';

export interface User {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  isActive: boolean;
  tokenVersion: number;
  createdAt: string;
  updatedAt: string;
}

export type PublicUser = Omit<User, 'passwordHash' | 'tokenVersion' | 'updatedAt'>;

export interface EventEntity {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
  ticketPrice: number;
  totalSeats: number;
  seatsAvailable: number;
  status: EventStatus;
  createdAt: string;
  updatedAt: string;
}

export interface BookingEntity {
  id: string;
  userId: string;
  eventId: string;
  tickets: number;
  totalPrice: number;
  status: BookingStatus;
  bookedAt: string;
  cancelledAt: string | null;
}

export interface BookingWithEvent extends BookingEntity {
  event: {
    id: string;
    eventCode: string;
    name: string;
    venue: string;
    category: string;
    dateTime: string;
    ticketPrice: number;
  };
}

export interface AuthTokenPayload {
  sub: string;
  email: string;
  role: UserRole;
  tokenVersion?: number;
  sid?: string;
}

export interface SessionClientMetadata {
  userAgent?: string | null;
  ipAddress?: string | null;
}

export interface RefreshSessionRecord {
  id: string;
  familyId: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  revokedAt: string | null;
  replacedById: string | null;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  lastUsedAt: string;
}

export interface AdminSummary {
  totalEvents: number;
  upcomingEvents: number;
  totalBookings: number;
  confirmedBookings: number;
  cancelledBookings: number;
  bookedSeats: number;
  bookingValue: number;
  totalAttendees: number;
}

export interface CategoryDistributionItem {
  category: string;
  eventCount: number;
  availableSeats: number;
  bookedSeats: number;
  bookingValue: number;
}

export interface BookingTrendItem {
  date: string;
  confirmedCount: number;
  cancelledCount: number;
  ticketsBooked: number;
  bookingValue: number;
}

export interface EventBookingStatItem {
  eventId: string;
  bookedSeats: number;
  bookingValue: number;
}

export interface AdminBookingRecord {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  eventId: string;
  eventCode: string;
  eventName: string;
  eventVenue: string;
  eventCategory: string;
  eventDateTime: string;
  tickets: number;
  totalPrice: number;
  status: BookingStatus;
  bookedAt: string;
  cancelledAt: string | null;
}

export interface AdminAttendeeRecord {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
  confirmedBookings: number;
  cancelledBookings: number;
  totalTickets: number;
  totalSpent: number;
}

export interface AdminDashboardData {
  summary: AdminSummary;
  categoryDistribution: CategoryDistributionItem[];
  bookingTrends: BookingTrendItem[];
  eventBookingStats: EventBookingStatItem[];
  bookings: AdminBookingRecord[];
  attendees: AdminAttendeeRecord[];
}
