import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Navbar } from '../src/components/Navbar';
import { BookingModal } from '../src/components/BookingModal';
import { AddSeatsModal } from '../src/components/AddSeatsModal';
import { EventFormModal } from '../src/components/EventFormModal';
import { AdminDashboardPage } from '../src/pages/AdminDashboardPage';
import { AuthContext, type AuthContextValue } from '../src/context/AuthContext';
import * as api from '../src/api/client';
import type { EventItem, UserProfile } from '../src/types';

vi.mock('../src/api/client', async () => {
  const actual = await vi.importActual<typeof import('../src/api/client')>('../src/api/client');
  return {
    ...actual,
    fetchMyBookings: vi.fn().mockResolvedValue([]),
    fetchAdminDashboard: vi.fn(),
    fetchEvents: vi.fn(),
  };
});

const attendeeUser: UserProfile = {
  id: 'u1',
  name: 'Alice Attendee',
  email: 'alice@example.com',
  role: 'user',
  createdAt: '2026-01-01T00:00:00Z',
};

const adminUser: UserProfile = {
  id: 'a1',
  name: 'System Admin',
  email: 'admin@example.com',
  role: 'admin',
  createdAt: '2026-01-01T00:00:00Z',
};

const sampleEvent: EventItem = {
  id: 'evt-1',
  eventCode: 'CON-100',
  name: 'Symphony Gala',
  venue: 'Main Hall',
  category: 'concert',
  dateTime: '2028-09-10T19:00:00.000Z',
  ticketPrice: 75,
  seatsAvailable: 40,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function renderNavbarWithAuth(userObj: UserProfile | null = attendeeUser) {
  const value: AuthContextValue = {
    user: userObj,
    token: userObj ? 'jwt-123' : null,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
  };
  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <AuthContext.Provider value={value}>
        <Navbar />
        <div data-testid="outside-area">Outside Surface</div>
        <Routes>
          <Route path="/dashboard" element={<p>Dashboard View</p>} />
          <Route path="/bookings" element={<p>Bookings View</p>} />
          <Route path="/profile" element={<p>Profile View</p>} />
          <Route path="/" element={<p>Landing View</p>} />
        </Routes>
      </AuthContext.Provider>
    </MemoryRouter>
  );
}

describe('Dropdown, Modal Dismissal, Escape Key & Event Listener Cleanup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.fetchMyBookings).mockResolvedValue([]);
    vi.mocked(api.fetchEvents).mockResolvedValue([sampleEvent]);
    vi.mocked(api.fetchAdminDashboard).mockResolvedValue({
      summary: {
        totalEvents: 1,
        upcomingEvents: 1,
        totalBookings: 0,
        confirmedBookings: 0,
        cancelledBookings: 0,
        bookedSeats: 0,
        bookingValue: 0,
        totalAttendees: 0,
      },
      categoryDistribution: [],
      bookingTrends: [],
      eventBookingStats: [],
      bookings: [],
      attendees: [],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('closes Navbar profile & notification dropdowns on Escape, outside clicks, menu item clicks, and cleans up listeners', async () => {
    const user = userEvent.setup();
    const removeSpy = vi.spyOn(document, 'removeEventListener');
    const { unmount } = renderNavbarWithAuth(attendeeUser);

    // Profile dropdown opens and closes on Escape
    const accountBtn = screen.getByRole('button', { name: /account menu/i });
    await user.click(accountBtn);
    expect(screen.getByRole('link', { name: /my profile/i })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('link', { name: /my profile/i })).not.toBeInTheDocument();

    // Notifications dropdown opens and closes on outside click
    await user.click(screen.getByRole('button', { name: /notifications/i }));
    expect(screen.getByText(/upcoming tickets/i)).toBeInTheDocument();

    await user.click(screen.getByTestId('outside-area'));
    expect(screen.queryByText(/upcoming tickets/i)).not.toBeInTheDocument();

    // Selecting menu item closes dropdown and navigates
    await user.click(accountBtn);
    await user.click(screen.getByRole('link', { name: /my profile/i }));
    await waitFor(() => {
      expect(screen.getByText('Profile View')).toBeInTheDocument();
    });
    expect(screen.queryByRole('link', { name: /my profile/i })).not.toBeInTheDocument();

    unmount();
    expect(removeSpy).toHaveBeenCalled();
  });

  it('closes AdminDashboardPage notification and profile dropdowns on outside clicks and Escape', async () => {
    const user = userEvent.setup();
    const value: AuthContextValue = {
      user: adminUser,
      token: 'admin-jwt',
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    };

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AuthContext.Provider value={value}>
          <div data-testid="admin-outside">Outside Admin</div>
          <AdminDashboardPage />
        </AuthContext.Provider>
      </MemoryRouter>
    );

    await screen.findByText('Total Events');

    // Open admin profile dropdown -> closes on Escape
    await user.click(screen.getByRole('button', { name: /admin profile menu/i }));
    expect(screen.getByRole('link', { name: /attendee catalog/i })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('link', { name: /attendee catalog/i })).not.toBeInTheDocument();

    // Open admin notifications dropdown -> closes on outside click
    await user.click(screen.getByRole('button', { name: /admin notifications/i }));
    expect(screen.getByText(/inventory alerts/i)).toBeInTheDocument();
    await user.click(screen.getByTestId('admin-outside'));
    expect(screen.queryByText(/inventory alerts/i)).not.toBeInTheDocument();
  });

  it('closes BookingModal, AddSeatsModal, and EventFormModal when pressing Escape', async () => {
    const user = userEvent.setup();

    const closeBooking = vi.fn();
    const { unmount: unmountBooking } = render(
      <BookingModal event={sampleEvent} onClose={closeBooking} onConfirm={vi.fn()} />
    );
    await user.keyboard('{Escape}');
    expect(closeBooking).toHaveBeenCalledTimes(1);
    unmountBooking();

    const closeSeats = vi.fn();
    const { unmount: unmountSeats } = render(
      <AddSeatsModal event={sampleEvent} onClose={closeSeats} onConfirm={vi.fn()} />
    );
    await user.keyboard('{Escape}');
    expect(closeSeats).toHaveBeenCalledTimes(1);
    unmountSeats();

    const closeEventForm = vi.fn();
    const { unmount: unmountEventForm } = render(
      <EventFormModal initialEvent={null} onClose={closeEventForm} onSave={vi.fn()} />
    );
    await user.keyboard('{Escape}');
    expect(closeEventForm).toHaveBeenCalledTimes(1);
    unmountEventForm();
  });
});
