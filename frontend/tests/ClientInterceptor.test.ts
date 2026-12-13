import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as api from '../src/api/client';

describe('API Client Interceptor & In-Memory Token Store', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    localStorage.clear();
    api.setAccessToken(null);
    api.registerSessionExpiredHandler(null);
    api.registerSessionRefreshedHandler(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    api.setAccessToken(null);
  });

  it('stores access tokens strictly in memory (never localStorage) and includes credentials on requests', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          user: {
            id: 'u1',
            name: 'Alice',
            email: 'alice@example.com',
            role: 'user',
            createdAt: '2026-01-01T00:00:00Z',
          },
          token: 'short-lived-access-1',
          accessToken: 'short-lived-access-1',
          expiresIn: '15m',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await api.loginApi('alice@example.com', 'Password123!');
    expect(res.token).toBe('short-lived-access-1');
    expect(api.getAccessToken()).toBe('short-lived-access-1');
    expect(localStorage.getItem('etbs_auth_token')).toBeNull();
    expect(localStorage.getItem('etbs_auth_user')).toBeNull();

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ events: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    await api.fetchEvents();

    const [, eventsInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(eventsInit.credentials).toBe('include');
    const headers = eventsInit.headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer short-lived-access-1');
    expect(headers.get('X-Requested-With')).toBe('EventPass');
  });

  it('coalesces simultaneous 401 responses into a single /auth/refresh request and retries each caller once', async () => {
    api.setAccessToken('expired-access-token');
    const refreshedHandler = vi.fn();
    api.registerSessionRefreshedHandler(refreshedHandler);

    let refreshCallCount = 0;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      const headers = init?.headers as Headers | undefined;
      const auth = headers?.get('Authorization');

      if (url.endsWith('/auth/refresh')) {
        refreshCallCount += 1;
        await new Promise((r) => setTimeout(r, 15));
        return new Response(
          JSON.stringify({
            user: {
              id: 'u1',
              name: 'Alice',
              email: 'alice@example.com',
              role: 'user',
              createdAt: '2026-01-01T00:00:00Z',
            },
            token: 'fresh-access-token',
            accessToken: 'fresh-access-token',
            expiresIn: '15m',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (auth === 'Bearer expired-access-token') {
        return new Response(
          JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Expired token' } }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.endsWith('/events')) {
        return new Response(JSON.stringify({ events: [{ id: 'e1', name: 'Live Jazz' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/bookings/me')) {
        return new Response(JSON.stringify({ bookings: [{ id: 'b1' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          user: {
            id: 'u1',
            name: 'Alice',
            email: 'alice@example.com',
            role: 'user',
            createdAt: '2026-01-01T00:00:00Z',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const [events, bookings, profile] = await Promise.all([
      api.fetchEvents(),
      api.fetchMyBookings(),
      api.fetchProfileApi(),
    ]);

    expect(refreshCallCount).toBe(1);
    expect(events).toHaveLength(1);
    expect(bookings).toHaveLength(1);
    expect(profile.email).toBe('alice@example.com');
    expect(api.getAccessToken()).toBe('fresh-access-token');
    expect(refreshedHandler).toHaveBeenCalledTimes(1);
  });

  it('prevents infinite retry loops if retry still returns 401 and triggers session expired callback', async () => {
    api.setAccessToken('stale-token');
    const expiredHandler = vi.fn();
    api.registerSessionExpiredHandler(expiredHandler);

    let refreshCount = 0;
    let meCount = 0;
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/auth/refresh')) {
        refreshCount += 1;
        return new Response(
          JSON.stringify({
            user: {
              id: 'u1',
              name: 'Alice',
              email: 'alice@example.com',
              role: 'user',
              createdAt: '2026-01-01T00:00:00Z',
            },
            token: 'revoked-token',
            accessToken: 'revoked-token',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      meCount += 1;
      return new Response(
        JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Revoked' } }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    });

    await expect(api.fetchProfileApi()).rejects.toMatchObject({ status: 401 });
    expect(refreshCount).toBe(1);
    expect(meCount).toBe(2); // Initial attempt + single retry only
    expect(api.getAccessToken()).toBeNull();
    expect(expiredHandler).toHaveBeenCalledTimes(1);
  });

  it('never attempts refresh on /auth/login 401 and clears state if refresh fails with network error', async () => {
    const expiredHandler = vi.fn();
    api.registerSessionExpiredHandler(expiredHandler);

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Invalid credentials' } }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      )
    );

    await expect(api.loginApi('a@b.com', 'wrong')).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(expiredHandler).not.toHaveBeenCalled();

    api.setAccessToken('old-token');
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Expired' } }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      )
    );
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await expect(api.fetchEvents()).rejects.toThrow();
    expect(api.getAccessToken()).toBeNull();
    expect(expiredHandler).toHaveBeenCalledTimes(1);
  });

  it('normalizes VITE_API_URL values with missing /api suffix or trailing slashes', () => {
    expect(api.normalizeApiBase(undefined)).toBe('/api');
    expect(api.normalizeApiBase('')).toBe('/api');
    expect(api.normalizeApiBase('   ')).toBe('/api');
    expect(api.normalizeApiBase('https://eventpass-api.onrender.com')).toBe(
      'https://eventpass-api.onrender.com/api'
    );
    expect(api.normalizeApiBase('https://eventpass-api.onrender.com/')).toBe(
      'https://eventpass-api.onrender.com/api'
    );
    expect(api.normalizeApiBase('https://eventpass-api.onrender.com/api/')).toBe(
      'https://eventpass-api.onrender.com/api'
    );
    expect(api.normalizeApiBase('/api/')).toBe('/api');
  });

  it('throws a clear ApiError when an API endpoint returns 200 text/html (SPA fallback misconfiguration)', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('<!doctype html><html><body>SPA</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })
    );

    await expect(api.loginApi('alice@example.com', 'Password@123')).rejects.toMatchObject({
      name: 'ApiError',
      code: 'INVALID_API_RESPONSE',
      status: 200,
    });

    fetchMock.mockResolvedValueOnce(
      new Response('<!doctype html><html><body>SPA</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })
    );

    await expect(api.refreshSessionApi()).rejects.toMatchObject({
      name: 'ApiError',
      code: 'INVALID_API_RESPONSE',
      status: 200,
    });
  });
});

