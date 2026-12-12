import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Navbar } from '../src/components/Navbar';
import { DashboardPage } from '../src/pages/DashboardPage';
import { MyBookingsPage } from '../src/pages/MyBookingsPage';
import { ProfilePage } from '../src/pages/ProfilePage';
import { AuthContext, type AuthContextValue } from '../src/context/AuthContext';
import * as api from '../src/api/client';
import type { BookingItem, EventItem, UserProfile } from '../src/types';

vi.mock('../src/api/client', async () => {
  const actual = await vi.importActual<typeof import('../src/api/client')>('../src/api/client');
  return {
    ...actual,
    fetchEvents: vi.fn(),
    searchEvents: vi.fn(),
    bookTickets: vi.fn(),
    fetchMyBookings: vi.fn(),
    cancelBooking: vi.fn(),
    updateProfileApi: vi.fn(),
  };
});

const attendeeUser: UserProfile = {
  id: 'u-att-1',
  name: 'Aadarsh Attendee',
  email: 'aadarsh@example.com',
  role: 'user',
  createdAt: '2026-12-01T10:00:00.000Z',
};

const eventsFixture: EventItem[] = [
  {
    id: 'e-con',
    eventCode: 'CON-1',
    name: 'Indie Night',
    venue: 'Hall A',
    category: 'concert',
    dateTime: '2028-09-01T19:00:00.000Z',
    ticketPrice: 120,
    seatsAvailable: 15,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'e-spt',
    eventCode: 'SPT-1',
    name: 'City Marathon Finals',
    venue: 'Stadium',
    category: 'sports',
    dateTime: '2028-08-15T18:00:00.000Z',
    ticketPrice: 45,
    seatsAvailable: 80,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

const bookingsFixture: BookingItem[] = [
  {
    id: 'b-upcoming',
    userId: 'u-att-1',
    eventId: 'e-con',
    tickets: 2,
    totalPrice: 240,
    status: 'confirmed',
    bookedAt: '2026-12-12T10:00:00.000Z',
    cancelledAt: null,
    event: {
      id: 'e-con',
      eventCode: 'CON-1',
      name: 'Upcoming Concert',
      venue: 'Hall A',
      category: 'concert',
      dateTime: '2028-09-01T19:00:00.000Z',
      ticketPrice: 120,
    },
  },
  {
    id: 'b-completed',
    userId: 'u-att-1',
    eventId: 'e-past',
    tickets: 1,
    totalPrice: 60,
    status: 'confirmed',
    bookedAt: '2020-01-01T10:00:00.000Z',
    cancelledAt: null,
    event: {
      id: 'e-past',
      eventCode: 'OLD-1',
      name: 'Completed Theatre Show',
      venue: 'Old Stage',
      category: 'theatre',
      dateTime: '2020-02-01T19:00:00.000Z',
      ticketPrice: 60,
    },
  },
  {
    id: 'b-cancelled',
    userId: 'u-att-1',
    eventId: 'e-spt',
    tickets: 1,
    totalPrice: 45,
    status: 'cancelled',
    bookedAt: '2026-12-11T10:00:00.000Z',
    cancelledAt: '2026-12-11T12:00:00.000Z',
    event: {
      id: 'e-spt',
      eventCode: 'SPT-1',
      name: 'Cancelled Match',
      venue: 'Stadium',
      category: 'sports',
      dateTime: '2028-08-15T18:00:00.000Z',
      ticketPrice: 45,
    },
  },
];

function renderWithAuth(
  ui: React.ReactElement,
  overrides: Partial<AuthContextValue> = {},
  initialRoute = '/'
) {
  const value: AuthContextValue = {
    user: attendeeUser,
    token: 'jwt-token',
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    updateUser: vi.fn(),
    ...overrides,
  };
  return {
    ...render(
      <MemoryRouter initialEntries={[initialRoute]}>
        <AuthContext.Provider value={value}>
          <Navbar />
          {ui}
        </AuthContext.Provider>
      </MemoryRouter>
    ),
    value,
  };
}

describe('Attendee Interface Experience', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.fetchEvents).mockResolvedValue(eventsFixture);
    vi.mocked(api.searchEvents).mockResolvedValue(eventsFixture);
    vi.mocked(api.fetchMyBookings).mockResolvedValue(bookingsFixture);
    vi.mocked(api.updateProfileApi).mockResolvedValue({
      ...attendeeUser,
      name: 'Updated Aadarsh',
    });
  });

  it('renders Attendee Navbar profile dropdown with My Profile, My Bookings, and Sign Out', async () => {
    const user = userEvent.setup();
    const logoutMock = vi.fn();
    renderWithAuth(<p>Home</p>, { logout: logoutMock });

    await user.click(screen.getByRole('button', { name: /account menu/i }));
    expect(screen.getByRole('link', { name: /my profile/i })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /my bookings/i }).length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole('button', { name: /sign out/i }));
    expect(logoutMock).toHaveBeenCalled();
  });

  it('supports category tabs, sorting, and list/grid view switching on DashboardPage', async () => {
    const user = userEvent.setup();
    renderWithAuth(<DashboardPage />);

    expect(await screen.findByText('Indie Night')).toBeInTheDocument();
    expect(screen.getByText('City Marathon Finals')).toBeInTheDocument();

    // Sort by price ascending -> City Marathon Finals ($45) appears before Indie Night ($120)
    await user.selectOptions(screen.getByLabelText(/sort events/i), 'price-asc');
    const headings = screen.getAllByRole('heading', { level: 3 });
    expect(headings[0]).toHaveTextContent('City Marathon Finals');

    // Toggle list layout
    await user.click(screen.getByRole('button', { name: /list view/i }));
    expect(screen.getByTestId('events-container')).toHaveAttribute('data-view', 'list');

    // Click Sports category pill -> triggers search or filters to sports
    await user.click(screen.getByRole('button', { name: /^sports$/i }));
    expect(screen.getByText('City Marathon Finals')).toBeInTheDocument();
    expect(screen.queryByText('Indie Night')).not.toBeInTheDocument();
  });

  it('filters bookings across Upcoming, Completed, and Cancelled tabs on MyBookingsPage', async () => {
    const user = userEvent.setup();
    renderWithAuth(<MyBookingsPage />);

    expect(await screen.findByText('Upcoming Concert')).toBeInTheDocument();
    expect(screen.getByText('Completed Theatre Show')).toBeInTheDocument();
    expect(screen.getByText('Cancelled Match')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /completed/i }));
    expect(screen.getByText('Completed Theatre Show')).toBeInTheDocument();
    expect(screen.queryByText('Upcoming Concert')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /cancelled/i }));
    expect(screen.getByText('Cancelled Match')).toBeInTheDocument();
    expect(screen.queryByText('Completed Theatre Show')).not.toBeInTheDocument();
  });

  it('renders User ProfilePage with real booking stats and saves updated name', async () => {
    const user = userEvent.setup();
    const updateUserMock = vi.fn();
    renderWithAuth(
      <Routes>
        <Route path="/profile" element={<ProfilePage />} />
      </Routes>,
      { updateUser: updateUserMock },
      '/profile'
    );

    expect(await screen.findByText('aadarsh@example.com')).toBeInTheDocument();
    expect(screen.getByText('$300.00')).toBeInTheDocument(); // 240 + 60 confirmed spend

    const nameInput = screen.getByLabelText(/full name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Updated Aadarsh');
    await user.click(screen.getByRole('button', { name: /save profile/i }));

    await waitFor(() => {
      expect(api.updateProfileApi).toHaveBeenCalledWith({ name: 'Updated Aadarsh' });
      expect(updateUserMock).toHaveBeenCalled();
    });
  });
});
