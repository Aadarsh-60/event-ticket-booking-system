import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import * as api from '../src/api/client';

function SessionProbe() {
  const { user, token, isInitializing, login, logout, logoutAll } = useAuth();
  return (
    <div>
      <span data-testid="init">{String(isInitializing)}</span>
      <span data-testid="user">{user ? `${user.email}:${user.role}` : 'anon'}</span>
      <span data-testid="token">{token ?? 'none'}</span>
      <button type="button" onClick={() => login('alice@example.com', 'Password123!')}>
        Do Login
      </button>
      <button type="button" onClick={() => logout()}>
        Do Logout
      </button>
      <button type="button" onClick={() => logoutAll?.()}>
        Do Logout All
      </button>
    </div>
  );
}

describe('AuthContext Session Lifecycle', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    localStorage.setItem('etbs_auth_token', 'legacy-leaked-token');
    localStorage.setItem('etbs_auth_user', '{"email":"legacy"}');
    api.setAccessToken(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('silently restores valid cookie session on mount without storing tokens in localStorage', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          user: {
            id: 'u1',
            name: 'Restored User',
            email: 'restored@example.com',
            role: 'user',
            createdAt: '2026-01-01T00:00:00Z',
          },
          token: 'restored-jwt',
          accessToken: 'restored-jwt',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    render(
      <AuthProvider>
        <SessionProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('init')).toHaveTextContent('false');
    });
    expect(screen.getByTestId('user')).toHaveTextContent('restored@example.com:user');
    expect(screen.getByTestId('token')).toHaveTextContent('restored-jwt');
    expect(localStorage.getItem('etbs_auth_token')).toBeNull();
    expect(localStorage.getItem('etbs_auth_user')).toBeNull();
  });

  it('handles unauthenticated startup cleanly and clears client state even if logout network call fails', async () => {
    const user = userEvent.setup();
    // Initial mount refresh returns 401 (not signed in)
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Missing' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    render(
      <AuthProvider>
        <SessionProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('init')).toHaveTextContent('false');
    });
    expect(screen.getByTestId('user')).toHaveTextContent('anon');

    // User signs in
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          user: {
            id: 'u2',
            name: 'Bob',
            email: 'bob@example.com',
            role: 'admin',
            createdAt: '2026-01-01T00:00:00Z',
          },
          token: 'bob-jwt',
          accessToken: 'bob-jwt',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    await user.click(screen.getByRole('button', { name: 'Do Login' }));
    await waitFor(() => {
      expect(screen.getByTestId('user')).toHaveTextContent('bob@example.com:admin');
    });
    expect(localStorage.getItem('etbs_auth_token')).toBeNull();

    // Network fails during logout-all: client state and memory token MUST still be wiped
    fetchMock.mockRejectedValueOnce(new TypeError('Network offline'));
    await user.click(screen.getByRole('button', { name: 'Do Logout All' }));

    await waitFor(() => {
      expect(screen.getByTestId('user')).toHaveTextContent('anon');
    });
    expect(screen.getByTestId('token')).toHaveTextContent('none');
    expect(api.getAccessToken()).toBeNull();
    expect(String(fetchMock.mock.calls[2][0])).toContain('/auth/logout-all');
  });
});

