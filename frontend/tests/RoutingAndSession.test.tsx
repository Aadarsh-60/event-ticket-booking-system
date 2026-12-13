import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { AppRoutes } from '../src/App';
import { AuthProvider } from '../src/context/AuthContext';
import * as api from '../src/api/client';

function HistoryBackTrigger() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate(-1)}>
      Simulate Browser Back
    </button>
  );
}

describe('Routing, Fresh Start, Session Restore, RBAC & Logout Navigation', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    api.setAccessToken(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    api.setAccessToken(null);
  });

  function jsonResponse(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  it('always displays the public LandingPage at / even when a valid authenticated session exists', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse({
          user: {
            id: 'admin-1',
            name: 'Admin Alice',
            email: 'admin@example.com',
            role: 'admin',
            createdAt: '2026-01-01T00:00:00Z',
          },
          token: 'admin-jwt',
          accessToken: 'admin-jwt',
        });
      }
      if (url.endsWith('/public/events')) {
        return jsonResponse({ events: [] });
      }
      if (url.endsWith('/bookings/me')) {
        return jsonResponse({ bookings: [] });
      }
      return jsonResponse({});
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(
      await screen.findByRole('heading', { name: /discover events\.\s*create memories\./i })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /open admin dashboard/i })).toHaveAttribute(
      'href',
      '/admin'
    );
    expect(screen.queryByRole('heading', { name: /overview/i })).not.toBeInTheDocument();
  });

  it('preserves protected /admin session on refresh without flashing login screen', async () => {
    let resolveRefresh!: (value: Response) => void;
    fetchMock.mockImplementation((url: string) => {
      if (url.endsWith('/auth/refresh')) {
        return new Promise<Response>((resolve) => {
          resolveRefresh = resolve;
        });
      }
      if (url.endsWith('/admin/dashboard')) {
        return Promise.resolve(
          jsonResponse({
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
          })
        );
      }
      if (url.endsWith('/events?includePast=true')) {
        return Promise.resolve(jsonResponse({ events: [] }));
      }
      return Promise.resolve(jsonResponse({}));
    });

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    // Waiting on startup refresh: must show session check status, NOT login redirect
    expect(screen.getByRole('status')).toHaveTextContent(/verifying your session/i);
    expect(screen.queryByRole('heading', { name: /welcome back/i })).not.toBeInTheDocument();

    await act(async () => {
      resolveRefresh(
        jsonResponse({
          user: {
            id: 'admin-1',
            name: 'Admin Alice',
            email: 'admin@example.com',
            role: 'admin',
            createdAt: '2026-01-01T00:00:00Z',
          },
          token: 'admin-jwt',
          accessToken: 'admin-jwt',
        })
      );
    });

    expect(await screen.findByRole('navigation', { name: /admin sidebar/i })).toBeInTheDocument();
  });

  it('redirects unauthenticated protected access to /login with destination preserved and blocks attendee access to /admin', async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse({ error: { code: 'UNAUTHORIZED', message: 'No session' } }, 401);
      }
      if (url.endsWith('/auth/login')) {
        return jsonResponse({
          user: {
            id: 'u1',
            name: 'Attendee User',
            email: 'user@example.com',
            role: 'user',
            createdAt: '2026-01-01T00:00:00Z',
          },
          token: 'user-jwt',
          accessToken: 'user-jwt',
        });
      }
      if (url.endsWith('/bookings/me')) {
        return jsonResponse({ bookings: [] });
      }
      if (url.endsWith('/events')) {
        return jsonResponse({ events: [] });
      }
      return jsonResponse({});
    });

    render(
      <MemoryRouter initialEntries={['/bookings']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    // Redirected to LoginPage cleanly once initialization confirms no session
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/email address/i), 'user@example.com');
    await user.type(screen.getByLabelText(/password/i), 'Password123!');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    // Should return directly to intended /bookings page after signing in!
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /my bookings/i })).toBeInTheDocument();
    });

    // Now test standard attendee trying to access /admin directly
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse({
          user: {
            id: 'u1',
            name: 'Attendee User',
            email: 'user@example.com',
            role: 'user',
            createdAt: '2026-01-01T00:00:00Z',
          },
          token: 'user-jwt',
        });
      }
      if (url.endsWith('/events') || url.endsWith('/bookings/me')) {
        return jsonResponse({ events: [], bookings: [] });
      }
      return jsonResponse({});
    });

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /explore upcoming events/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole('navigation', { name: /admin sidebar/i })).not.toBeInTheDocument();
  });

  it('supports Logout All Devices from ProfilePage, redirects to /, and prevents Back navigation from revealing protected pages', async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse({
          user: {
            id: 'u1',
            name: 'Attendee User',
            email: 'user@example.com',
            role: 'user',
            createdAt: '2026-01-01T00:00:00Z',
          },
          token: 'user-jwt',
        });
      }
      if (url.endsWith('/bookings/me') || url.endsWith('/events') || url.endsWith('/public/events')) {
        return jsonResponse({ bookings: [], events: [] });
      }
      if (url.endsWith('/auth/logout-all')) {
        return jsonResponse({ message: 'Logged out from all devices' });
      }
      return jsonResponse({});
    });

    render(
      <MemoryRouter initialEntries={['/dashboard', '/profile']} initialIndex={1}>
        <AuthProvider>
          <AppRoutes />
          <HistoryBackTrigger />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByRole('button', { name: /sign out all devices/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /sign out all devices/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /discover events\.\s*create memories\./i })
      ).toBeInTheDocument();
    });
    expect(api.getAccessToken()).toBeNull();
    const logoutAllCall = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/auth/logout-all'));
    expect(logoutAllCall).toBeDefined();
    expect((logoutAllCall![1]?.headers as Headers).get('Authorization')).toBe('Bearer user-jwt');

    // Navigating back into protected history entry (/dashboard) must redirect to login, not render DashboardPage
    await user.click(screen.getByRole('button', { name: /simulate browser back/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole('heading', { name: /explore upcoming events/i })).not.toBeInTheDocument();
  });
});
