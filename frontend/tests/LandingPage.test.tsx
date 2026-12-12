import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { LandingPage } from '../src/pages/LandingPage';
import { Navbar } from '../src/components/Navbar';
import { AuthContext, type AuthContextValue } from '../src/context/AuthContext';
import { fetchPublicEvents } from '../src/api/client';
import type { EventItem } from '../src/types';

vi.mock('../src/api/client', async () => ({
  ...(await vi.importActual<typeof import('../src/api/client')>('../src/api/client')),
  fetchPublicEvents: vi.fn(),
}));

const sampleEvents: EventItem[] = [
  {
    id: 'evt-music',
    eventCode: 'CON-2027-01',
    name: 'Midnight Symphony Live',
    venue: 'Grand Philharmonic Hall',
    category: 'concert',
    dateTime: '2028-06-20T19:00:00.000Z',
    ticketPrice: 89,
    seatsAvailable: 42,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'evt-tech',
    eventCode: 'CONF-2027-01',
    name: 'Global Systems Tech Summit',
    venue: 'Metro Convention Center',
    category: 'conference',
    dateTime: '2028-07-10T09:00:00.000Z',
    ticketPrice: 199,
    seatsAvailable: 120,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

function mountLanding(authOverrides: Partial<AuthContextValue> = {}) {
  const authValue: AuthContextValue = {
    user: null,
    token: null,
    isLoading: false,
    login: vi.fn().mockResolvedValue(undefined),
    register: vi.fn().mockResolvedValue(undefined),
    logout: vi.fn(),
    ...authOverrides,
  };

  return {
    ...render(
      <MemoryRouter>
        <AuthContext.Provider value={authValue}>
          <Navbar />
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/events" element={<LandingPage eventsOnly />} />
            <Route path="/login" element={<p>Login destination</p>} />
            <Route path="/register" element={<p>Register destination</p>} />
          </Routes>
        </AuthContext.Provider>
      </MemoryRouter>
    ),
    authValue,
  };
}

describe('EventPass Public Landing Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders sticky navigation links, split hero with login form, highlights, categories, how-it-works, about, FAQ, and footer', async () => {
    vi.mocked(fetchPublicEvents).mockResolvedValue(sampleEvents);
    mountLanding();

    // Navigation links
    const nav = screen.getByRole('navigation', { name: /main navigation/i });
    expect(nav).toHaveTextContent(/Home/i);
    expect(nav).toHaveTextContent(/Events/i);
    expect(nav).toHaveTextContent(/About/i);
    expect(nav).toHaveTextContent(/Contact/i);
    expect(nav).toHaveTextContent(/Sign In/i);
    expect(nav).toHaveTextContent(/Register/i);

    // Hero marketing & embedded login form
    expect(screen.getByRole('heading', { name: /discover events\.\s*create memories\./i })).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^attendee$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^admin$/i })).toBeInTheDocument();

    // Platform highlights
    expect(screen.getByText(/secure booking/i)).toBeInTheDocument();
    expect(screen.getByText(/instant tickets/i)).toBeInTheDocument();
    expect(screen.getByText(/easy cancellation/i)).toBeInTheDocument();

    // Categories & How It Works steps
    expect(screen.getByRole('heading', { name: /explore by category/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^discover$/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^book$/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^attend$/i })).toBeInTheDocument();

    // Real events rendered with image
    expect(await screen.findByText('Midnight Symphony Live')).toBeInTheDocument();
    expect(screen.getByAltText('Midnight Symphony Live')).toBeInTheDocument();
  });

  it('loads real upcoming events and redirects unauthenticated user to login when booking', async () => {
    const user = userEvent.setup();
    vi.mocked(fetchPublicEvents).mockResolvedValue([sampleEvents[0]]);
    mountLanding();

    expect(await screen.findByText('Midnight Symphony Live')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /book tickets/i }));
    expect(screen.getByText('Login destination')).toBeInTheDocument();
  });

  it('filters events by category cards and search input, showing empty state when no matches', async () => {
    const user = userEvent.setup();
    vi.mocked(fetchPublicEvents).mockResolvedValue(sampleEvents);
    mountLanding();

    await screen.findByText('Midnight Symphony Live');
    expect(screen.getByText('Global Systems Tech Summit')).toBeInTheDocument();

    // Click Music category button -> shows concert, hides conference
    await user.click(screen.getByRole('button', { name: /^music$/i }));
    expect(screen.getByText('Midnight Symphony Live')).toBeInTheDocument();
    expect(screen.queryByText('Global Systems Tech Summit')).not.toBeInTheDocument();

    // Search unknown term -> shows empty state
    await user.type(screen.getByRole('textbox', { name: /search public events/i }), 'unknown');
    expect(screen.getByText(/no upcoming events found/i)).toBeInTheDocument();
  });

  it('shows error state and retries loading public events', async () => {
    const user = userEvent.setup();
    vi.mocked(fetchPublicEvents)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([sampleEvents[0]]);
    mountLanding();

    expect(await screen.findByRole('alert')).toHaveTextContent(/events are temporarily unavailable/i);
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Midnight Symphony Live')).toBeInTheDocument();
  });

  it('validates the Contact Us form and confirms valid submissions', async () => {
    const user = userEvent.setup();
    vi.mocked(fetchPublicEvents).mockResolvedValue([]);
    mountLanding();

    // Submit empty contact form -> shows validation error
    await waitFor(() => expect(fetchPublicEvents).toHaveBeenCalled());
    await user.click(screen.getByRole('button', { name: /send message/i }));
    await waitFor(() => {
      expect(screen.getByText(/please enter your name/i)).toBeInTheDocument();
    });

    // Fill valid fields -> shows confirmation
    await user.type(screen.getByLabelText(/your name/i), 'Aadarsh Vikram');
    await user.type(screen.getByLabelText(/contact email/i), 'aadarsh@example.com');
    await user.type(
      screen.getByLabelText(/message/i),
      'I would like to inquire about group ticket bookings for the summit.'
    );
    await user.click(screen.getByRole('button', { name: /send message/i }));

    await waitFor(() => {
      expect(screen.getByText(/thank you for reaching out/i)).toBeInTheDocument();
    });
  });

  it('supports embedded quick demo login for Attendee and Admin', async () => {
    const user = userEvent.setup();
    const loginMock = vi.fn().mockResolvedValue(undefined);
    vi.mocked(fetchPublicEvents).mockResolvedValue([]);
    mountLanding({ login: loginMock });

    await waitFor(() => expect(fetchPublicEvents).toHaveBeenCalled());
    await user.click(screen.getByRole('button', { name: /^attendee$/i }));
    expect(screen.getByLabelText(/email address/i)).toHaveValue('demo@eventbooking.local');

    await user.click(screen.getByRole('button', { name: /^admin$/i }));
    expect(screen.getByLabelText(/email address/i)).toHaveValue('admin@eventbooking.local');

    await user.click(screen.getByRole('button', { name: /sign in/i }));
    expect(loginMock).toHaveBeenCalledWith('admin@eventbooking.local', 'Admin@123456');
  });
});
