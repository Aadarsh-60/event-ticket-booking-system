export type UserRole = 'user' | 'admin';

export type BookingStatus = 'confirmed' | 'cancelled';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

export interface AuthResponse {
  user: UserProfile;
  token: string;
  accessToken?: string;
  expiresIn?: string;
}

export interface UpdateProfilePayload {
  name?: string;
  currentPassword?: string;
  newPassword?: string;
}

export interface EventItem {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
  ticketPrice: number;
  seatsAvailable: number;
  createdAt: string;
  updatedAt: string;
}

export interface BookingItem {
  id: string;
  userId: string;
  eventId: string;
  tickets: number;
  totalPrice: number;
  status: BookingStatus;
  bookedAt: string;
  cancelledAt: string | null;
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

export interface EventSearchParams {
  name?: string;
  venue?: string;
  category?: string;
  startDate?: string;
  endDate?: string;
  minPrice?: string;
  maxPrice?: string;
}

export interface CreateEventPayload {
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
  ticketPrice: number;
  seatsAvailable: number;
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
