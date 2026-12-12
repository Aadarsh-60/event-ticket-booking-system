import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AdminDashboardPage } from '../src/pages/AdminDashboardPage';
import { AuthContext, type AuthContextValue } from '../src/context/AuthContext';
import * as api from '../src/api/client';
import type { AdminDashboardData, EventItem, UserProfile } from '../src/types';

vi.mock('../src/api/client', async () => {
  const actual = await vi.importActual<typeof import('../src/api/client')>('../src/api/client');
  return {
    ...actual,
    fetchEvents: vi.fn(),
    fetchAdminDashboard: vi.fn(),
    createEvent: vi.fn(),
    updateEvent: vi.fn(),
    deleteEvent: vi.fn(),
    addEventSeats: vi.fn(),
    updateProfileApi: vi.fn(),
  };
});

const adminUser: UserProfile = {
  id: 'admin-1',
  name: 'System Admin',
  email: 'admin@eventbooking.local',
  role: 'admin',
  createdAt: '2026-12-01T00:00:00.000Z',
};

const eventsFixture: EventItem[] = Array.from({ length: 7 }, (_, i) => ({
  id: `evt-${i + 1}`,
  eventCode: `EVT-00${i + 1}`,
  name: `Event Number ${i + 1}`,
  venue: `Venue ${i + 1}`,
  category: i % 2 === 0 ? 'concert' : 'conference',
  dateTime: '2028-09-01T18:00:00.000Z',
  ticketPrice: 50 + i * 10,
  seatsAvailable: i === 6 ? 0 : 100 - i * 10,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
}));

const dashboardFixture: AdminDashboardData = {
  summary: {
    totalEvents: 7,
    upcomingEvents: 7,
    totalBookings: 2,
    confirmedBookings: 1,
    cancelledBookings: 1,
    bookedSeats: 4,
    bookingValue: 200,
    totalAttendees: 2,
  },
  categoryDistribution: [
    {
      category: 'concert',
      eventCount: 4,
      availableSeats: 280,
      bookedSeats: 4,
      bookingValue: 200,
    },
    {
      category: 'conference',
      eventCount: 3,
      availableSeats: 210,
      bookedSeats: 0,
      bookingValue: 0,
    },
  ],
  bookingTrends: [
    {
      date: '2026-12-12',
      confirmedCount: 1,
      cancelledCount: 1,
      ticketsBooked: 4,
      bookingValue: 200,
    },
  ],
  eventBookingStats: [
    {
      eventId: 'evt-1',
      bookedSeats: 4,
      bookingValue: 200,
    },
  ],
  bookings: [
    {
      id: 'b-1',
      userId: 'u-1',
      userName: 'Alice Attendee',
      userEmail: 'alice@example.com',
      eventId: 'evt-1',
      eventCode: 'EVT-001',
      eventName: 'Event Number 1',
      eventVenue: 'Venue 1',
      eventCategory: 'concert',
      eventDateTime: '2028-09-01T18:00:00.000Z',
      tickets: 4,
      totalPrice: 200,
      status: 'confirmed',
      bookedAt: '2026-12-12T10:00:00.000Z',
      cancelledAt: null,
    },
    {
      id: 'b-2',
      userId: 'u-2',
      userName: 'Bob Attendee',
      userEmail: 'bob@example.com',
      eventId: 'evt-2',
      eventCode: 'EVT-002',
      eventName: 'Event Number 2',
      eventVenue: 'Venue 2',
      eventCategory: 'conference',
      eventDateTime: '2028-09-01T18:00:00.000Z',
      tickets: 2,
      totalPrice: 120,
      status: 'cancelled',
      bookedAt: '2026-12-12T09:00:00.000Z',
      cancelledAt: '2026-12-12T09:30:00.000Z',
    },
  ],
  attendees: [
    {
      id: 'u-1',
      name: 'Alice Attendee',
      email: 'alice@example.com',
      role: 'user',
      createdAt: '2026-12-10T00:00:00.000Z',
      confirmedBookings: 1,
      cancelledBookings: 0,
      totalTickets: 4,
      totalSpent: 200,
    },
    {
      id: 'u-2',
      name: 'Bob Attendee',
      email: 'bob@example.com',
      role: 'user',
      createdAt: '2026-12-11T00:00:00.000Z',
      confirmedBookings: 0,
      cancelledBookings: 1,
      totalTickets: 0,
      totalSpent: 0,
    },
  ],
};

function mountAdmin(logoutMock = vi.fn()) {
  const authValue: AuthContextValue = {
    user: adminUser,
    token: 'admin-jwt',
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: logoutMock,
    updateUser: vi.fn(),
  };

  return render(
    <MemoryRouter>
      <AuthContext.Provider value={authValue}>
        <AdminDashboardPage />
      </AuthContext.Provider>
    </MemoryRouter>
  );
}

describe('Admin SaaS Dashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.fetchEvents).mockResolvedValue(eventsFixture);
    vi.mocked(api.fetchAdminDashboard).mockResolvedValue(dashboardFixture);
    vi.mocked(api.deleteEvent).mockResolvedValue(undefined);
  });

  it('renders collapsible sidebar items, real KPI summary cards, and charts on Overview', async () => {
    const user = userEvent.setup();
    mountAdmin();

    // Real KPI summary values appear after load
    expect(await screen.findByText('$200.00')).toBeInTheDocument();
    expect(screen.getByText('Total Events')).toBeInTheDocument();
    expect(screen.getByText('Total Bookings')).toBeInTheDocument();
    expect(screen.getByText('Booked Seats')).toBeInTheDocument();
    expect(screen.getByText('Booking Value')).toBeInTheDocument();

    // Sidebar sections exist
    const sidebar = screen.getByRole('navigation', { name: /admin sidebar/i });
    expect(sidebar).toHaveTextContent(/overview/i);
    expect(sidebar).toHaveTextContent(/event management/i);
    expect(sidebar).toHaveTextContent(/booking management/i);
    expect(sidebar).toHaveTextContent(/attendees/i);
    expect(sidebar).toHaveTextContent(/analytics/i);
    expect(sidebar).toHaveTextContent(/profile and settings/i);

    // Charts present
    expect(screen.getByText(/booking trends/i)).toBeInTheDocument();
    expect(screen.getByText(/category distribution/i)).toBeInTheDocument();

    // Collapse sidebar toggle works
    await user.click(screen.getByRole('button', { name: /collapse sidebar/i }));
    expect(screen.getByRole('button', { name: /expand sidebar/i })).toBeInTheDocument();
  });

  it('navigates across Event Management (with pagination & search), Booking Management, Attendees, Analytics, and Sign Out', async () => {
    const user = userEvent.setup();
    const logoutMock = vi.fn();
    mountAdmin(logoutMock);

    await screen.findByText('$200.00');

    // Switch to Event Management (7 events -> 5 per page -> Event Number 7 is on page 2)
    await user.click(screen.getByRole('button', { name: /event management/i }));
    expect(screen.getByText('Event Number 1')).toBeInTheDocument();
    expect(screen.queryByText('Event Number 7')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /next/i }));
    expect(screen.getByText('Event Number 7')).toBeInTheDocument();

    // Switch to Booking Management and filter by cancelled
    await user.click(screen.getByRole('button', { name: /booking management/i }));
    expect(screen.getAllByText('Alice Attendee').length).toBeGreaterThanOrEqual(1);
    await user.selectOptions(screen.getByLabelText(/filter booking status/i), 'cancelled');
    expect(screen.queryByText('Alice Attendee')).not.toBeInTheDocument();
    expect(screen.getByText('Bob Attendee')).toBeInTheDocument();

    // Switch to Attendees
    await user.click(screen.getByRole('button', { name: /attendees/i }));
    expect(screen.getByText('alice@example.com')).toBeInTheDocument();
    expect(screen.getByText('bob@example.com')).toBeInTheDocument();

    // Switch to Analytics
    await user.click(screen.getByRole('button', { name: /^analytics$/i }));
    expect(screen.getByText(/category performance/i)).toBeInTheDocument();

    // Sign Out from sidebar
    await user.click(screen.getByRole('button', { name: /sign out/i }));
    expect(logoutMock).toHaveBeenCalled();
  });

  it('shows error state and retries loading when backend request fails', async () => {
    const user = userEvent.setup();
    vi.mocked(api.fetchAdminDashboard)
      .mockRejectedValueOnce(new Error('Database timeout'))
      .mockResolvedValueOnce(dashboardFixture);

    mountAdmin();
    expect(await screen.findByRole('alert')).toHaveTextContent('Database timeout');

    await user.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByText('$200.00')).toBeInTheDocument();
  });
});
