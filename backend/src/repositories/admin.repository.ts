import type { DatabaseManager } from '../db/database';
import type {
  AdminAttendeeRecord,
  AdminBookingRecord,
  AdminDashboardData,
  BookingStatus,
  BookingTrendItem,
  CategoryDistributionItem,
  EventBookingStatItem,
  UserRole,
} from '../domain/types';
import type { IAdminRepository } from './interfaces';
import { toIso } from './mappers';

interface SummaryRow {
  total_events: string;
  upcoming_events: string;
  total_bookings: string;
  confirmed_bookings: string;
  cancelled_bookings: string;
  booked_seats: string;
  booking_value: string;
  total_attendees: string;
}

interface CategoryRow {
  category: string;
  event_count: string;
  available_seats: string;
  booked_seats: string;
  booking_value: string;
}

interface TrendRow {
  date: string;
  confirmed_count: string;
  cancelled_count: string;
  tickets_booked: string;
  booking_value: string;
}

interface EventStatRow {
  event_id: string;
  booked_seats: string;
  booking_value: string;
}

interface BookingJoinRow {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  event_id: string;
  event_code: string;
  event_name: string;
  event_venue: string;
  event_category: string;
  event_date_time: Date | string;
  tickets: number;
  total_price: number | string;
  status: BookingStatus;
  booked_at: Date | string;
  cancelled_at: Date | string | null;
}

interface AttendeeRow {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  created_at: Date | string;
  confirmed_bookings: string;
  cancelled_bookings: string;
  total_tickets: string;
  total_spent: string;
}

export class PostgresAdminRepository implements IAdminRepository {
  constructor(private readonly dbManager: DatabaseManager) {}

  public async getDashboardData(nowIso: string): Promise<AdminDashboardData> {
    const [summaryRes, categoryRes, trendRes, eventStatRes, bookingsRes, attendeesRes] =
      await Promise.all([
        this.dbManager.query<SummaryRow>(
          `SELECT
             (SELECT COUNT(*) FROM events)::text AS total_events,
             (SELECT COUNT(*) FROM events WHERE date_time > $1)::text AS upcoming_events,
             (SELECT COUNT(*) FROM bookings)::text AS total_bookings,
             (SELECT COUNT(*) FROM bookings WHERE status = 'confirmed')::text AS confirmed_bookings,
             (SELECT COUNT(*) FROM bookings WHERE status = 'cancelled')::text AS cancelled_bookings,
             COALESCE((SELECT SUM(tickets) FROM bookings WHERE status = 'confirmed'), 0)::text AS booked_seats,
             COALESCE((SELECT SUM(total_price) FROM bookings WHERE status = 'confirmed'), 0)::text AS booking_value,
             (SELECT COUNT(*) FROM users WHERE role = 'user')::text AS total_attendees`,
          [nowIso]
        ),
        this.dbManager.query<CategoryRow>(
          `SELECT
             LOWER(e.category) AS category,
             COUNT(DISTINCT e.id)::text AS event_count,
             COALESCE(SUM(DISTINCT_SEATS.seats_available), 0)::text AS available_seats,
             COALESCE(SUM(CASE WHEN b.status = 'confirmed' THEN b.tickets ELSE 0 END), 0)::text AS booked_seats,
             COALESCE(SUM(CASE WHEN b.status = 'confirmed' THEN b.total_price ELSE 0 END), 0)::text AS booking_value
           FROM events e
           LEFT JOIN (SELECT id, seats_available FROM events) DISTINCT_SEATS ON DISTINCT_SEATS.id = e.id
           LEFT JOIN bookings b ON b.event_id = e.id
           GROUP BY LOWER(e.category)
           ORDER BY COUNT(DISTINCT e.id) DESC, LOWER(e.category) ASC`
        ),
        this.dbManager.query<TrendRow>(
          `SELECT
             TO_CHAR(booked_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date,
             COUNT(*) FILTER (WHERE status = 'confirmed')::text AS confirmed_count,
             COUNT(*) FILTER (WHERE status = 'cancelled')::text AS cancelled_count,
             COALESCE(SUM(tickets) FILTER (WHERE status = 'confirmed'), 0)::text AS tickets_booked,
             COALESCE(SUM(total_price) FILTER (WHERE status = 'confirmed'), 0)::text AS booking_value
           FROM bookings
           GROUP BY TO_CHAR(booked_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')
           ORDER BY date ASC`
        ),
        this.dbManager.query<EventStatRow>(
          `SELECT
             event_id,
             COALESCE(SUM(tickets) FILTER (WHERE status = 'confirmed'), 0)::text AS booked_seats,
             COALESCE(SUM(total_price) FILTER (WHERE status = 'confirmed'), 0)::text AS booking_value
           FROM bookings
           GROUP BY event_id`
        ),
        this.dbManager.query<BookingJoinRow>(
          `SELECT
             b.id,
             b.user_id,
             u.name AS user_name,
             u.email AS user_email,
             b.event_id,
             e.event_code,
             e.name AS event_name,
             e.venue AS event_venue,
             e.category AS event_category,
             e.date_time AS event_date_time,
             b.tickets,
             b.total_price,
             b.status,
             b.booked_at,
             b.cancelled_at
           FROM bookings b
           INNER JOIN users u ON u.id = b.user_id
           INNER JOIN events e ON e.id = b.event_id
           ORDER BY b.booked_at DESC`
        ),
        this.dbManager.query<AttendeeRow>(
          `SELECT
             u.id,
             u.name,
             u.email,
             u.role,
             u.created_at,
             COUNT(*) FILTER (WHERE b.status = 'confirmed')::text AS confirmed_bookings,
             COUNT(*) FILTER (WHERE b.status = 'cancelled')::text AS cancelled_bookings,
             COALESCE(SUM(b.tickets) FILTER (WHERE b.status = 'confirmed'), 0)::text AS total_tickets,
             COALESCE(SUM(b.total_price) FILTER (WHERE b.status = 'confirmed'), 0)::text AS total_spent
           FROM users u
           LEFT JOIN bookings b ON b.user_id = u.id
           WHERE u.role = 'user'
           GROUP BY u.id
           ORDER BY u.created_at DESC`
        ),
      ]);

    const s = summaryRes.rows[0];

    // Recompute per-category availableSeats safely without join multiplication
    const categorySeatsRes = await this.dbManager.query<{
      category: string;
      available_seats: string;
    }>(
      `SELECT LOWER(category) AS category, COALESCE(SUM(seats_available), 0)::text AS available_seats
       FROM events
       GROUP BY LOWER(category)`
    );
    const availableSeatsByCategory = new Map<string, number>();
    for (const row of categorySeatsRes.rows) {
      availableSeatsByCategory.set(row.category, Number(row.available_seats));
    }

    const categoryDistribution: CategoryDistributionItem[] = categoryRes.rows.map((row) => ({
      category: row.category,
      eventCount: Number(row.event_count),
      availableSeats: availableSeatsByCategory.get(row.category) ?? 0,
      bookedSeats: Number(row.booked_seats),
      bookingValue: Number(Number(row.booking_value).toFixed(2)),
    }));

    const bookingTrends: BookingTrendItem[] = trendRes.rows.map((row) => ({
      date: row.date,
      confirmedCount: Number(row.confirmed_count),
      cancelledCount: Number(row.cancelled_count),
      ticketsBooked: Number(row.tickets_booked),
      bookingValue: Number(Number(row.booking_value).toFixed(2)),
    }));

    const eventBookingStats: EventBookingStatItem[] = eventStatRes.rows.map((row) => ({
      eventId: row.event_id,
      bookedSeats: Number(row.booked_seats),
      bookingValue: Number(Number(row.booking_value).toFixed(2)),
    }));

    const bookings: AdminBookingRecord[] = bookingsRes.rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      userName: row.user_name,
      userEmail: row.user_email,
      eventId: row.event_id,
      eventCode: row.event_code,
      eventName: row.event_name,
      eventVenue: row.event_venue,
      eventCategory: row.event_category,
      eventDateTime: toIso(row.event_date_time),
      tickets: Number(row.tickets),
      totalPrice: Number(row.total_price),
      status: row.status,
      bookedAt: toIso(row.booked_at),
      cancelledAt: row.cancelled_at ? toIso(row.cancelled_at) : null,
    }));

    const attendees: AdminAttendeeRecord[] = attendeesRes.rows.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      createdAt: toIso(row.created_at),
      confirmedBookings: Number(row.confirmed_bookings),
      cancelledBookings: Number(row.cancelled_bookings),
      totalTickets: Number(row.total_tickets),
      totalSpent: Number(Number(row.total_spent).toFixed(2)),
    }));

    return {
      summary: {
        totalEvents: Number(s.total_events),
        upcomingEvents: Number(s.upcoming_events),
        totalBookings: Number(s.total_bookings),
        confirmedBookings: Number(s.confirmed_bookings),
        cancelledBookings: Number(s.cancelled_bookings),
        bookedSeats: Number(s.booked_seats),
        bookingValue: Number(Number(s.booking_value).toFixed(2)),
        totalAttendees: Number(s.total_attendees),
      },
      categoryDistribution,
      bookingTrends,
      eventBookingStats,
      bookings,
      attendees,
    };
  }
}
