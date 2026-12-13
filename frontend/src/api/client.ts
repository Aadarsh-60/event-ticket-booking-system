import type {
  AdminDashboardData,
  AuthResponse,
  BookingItem,
  CreateEventPayload,
  EventItem,
  EventSearchParams,
  UpdateProfilePayload,
  UserProfile,
} from '../types';

/**
 * Normalizes VITE_API_URL so either a host root ("https://api.example.com") or an explicit
 * "/api" base URL ("https://api.example.com/api/") resolves cleanly without double slashes.
 */
export function normalizeApiBase(raw?: string): string {
  const trimmed = raw?.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return '/api';
  }
  return trimmed.endsWith('/api') ? trimmed : `${trimmed}/api`;
}

const API_BASE = normalizeApiBase(import.meta.env.VITE_API_URL as string | undefined);

const LEGACY_TOKEN_STORAGE_KEY = 'etbs_auth_token';
const LEGACY_USER_STORAGE_KEY = 'etbs_auth_user';
const SKIP_REFRESH_PATHS = new Set(['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout']);

let memoryAccessToken: string | null = null;
let refreshInFlight: Promise<AuthResponse> | null = null;
let authGeneration = 0;
let sessionExpiredHandler: (() => void) | null = null;
let sessionRefreshedHandler: ((auth: AuthResponse) => void) | null = null;

export function getAccessToken(): string | null {
  return memoryAccessToken;
}

export function setAccessToken(token: string | null): void {
  if (token !== memoryAccessToken) {
    authGeneration += 1;
  }
  memoryAccessToken = token;
}

export function purgeLegacyAuthStorage(): void {
  try {
    localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
    localStorage.removeItem(LEGACY_USER_STORAGE_KEY);
  } catch {
    // Ignore storage access errors in constrained browser environments.
  }
}

export function registerSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

export function registerSessionRefreshedHandler(
  handler: ((auth: AuthResponse) => void) | null
): void {
  sessionRefreshedHandler = handler;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function parseJsonPayload<T>(response: Response): Promise<T> {
  if (response.status === 204 || response.headers.get('content-length') === '0') {
    return null as T;
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new ApiError(
      response.status,
      'INVALID_API_RESPONSE',
      'Received unexpected non-JSON response from API. Verify VITE_API_URL points to the backend /api endpoint.'
    );
  }

  return (await response.json()) as T;
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  const isJson = response.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await response.json() : null;
  const errObj = data?.error;
  const message =
    errObj?.details?.[0]?.message ||
    errObj?.message ||
    `Request failed with status ${response.status}`;
  return new ApiError(response.status, errObj?.code || 'REQUEST_ERROR', message);
}

function normalizeAuthPayload(data: AuthResponse): AuthResponse {
  const token = data.accessToken ?? data.token;
  return {
    ...data,
    token,
    accessToken: token,
  };
}

async function executeRefreshRequest(): Promise<AuthResponse> {
  const startGeneration = authGeneration;
  const response = await fetch(`${API_BASE}/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
    headers: new Headers({
      'X-Requested-With': 'EventPass',
    }),
  });

  if (!response.ok) {
    if (startGeneration === authGeneration) {
      memoryAccessToken = null;
    }
    throw await parseErrorResponse(response);
  }

  const raw = await parseJsonPayload<AuthResponse>(response);
  const normalized = normalizeAuthPayload(raw);

  // If the user logged out or switched accounts while refresh was in flight, discard stale result.
  if (startGeneration !== authGeneration) {
    throw new ApiError(401, 'SESSION_INVALIDATED', 'Session state changed during refresh');
  }

  memoryAccessToken = normalized.token;
  sessionRefreshedHandler?.(normalized);
  return normalized;
}

/**
 * Coalesces simultaneous refresh attempts into one backend rotation call so concurrent
 * expired requests do not trigger spurious refresh-token reuse detection.
 */
export async function refreshSessionApi(): Promise<AuthResponse> {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = executeRefreshRequest().finally(() => {
    refreshInFlight = null;
  });

  return refreshInFlight;
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  allowRetry = true
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'EventPass');
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryAccessToken) {
    headers.set('Authorization', `Bearer ${memoryAccessToken}`);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers,
  });

  if (response.status === 401 && !SKIP_REFRESH_PATHS.has(path)) {
    if (allowRetry) {
      try {
        await refreshSessionApi();
      } catch (refreshError) {
        memoryAccessToken = null;
        sessionExpiredHandler?.();
        throw refreshError;
      }
      return request<T>(path, init, false);
    }

    memoryAccessToken = null;
    sessionExpiredHandler?.();
    throw await parseErrorResponse(response);
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return parseJsonPayload<T>(response);
}

export async function loginApi(email: string, password: string): Promise<AuthResponse> {
  const raw = await request<AuthResponse>(
    '/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    },
    false
  );
  const normalized = normalizeAuthPayload(raw);
  setAccessToken(normalized.token);
  return normalized;
}

export async function registerApi(
  name: string,
  email: string,
  password: string
): Promise<AuthResponse> {
  const raw = await request<AuthResponse>(
    '/auth/register',
    {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    },
    false
  );
  const normalized = normalizeAuthPayload(raw);
  setAccessToken(normalized.token);
  return normalized;
}

export async function logoutApi(allDevices = false): Promise<void> {
  const bearerForLogout = memoryAccessToken;
  authGeneration += 1;
  memoryAccessToken = null;
  await request<{ message: string }>(
    allDevices ? '/auth/logout-all' : '/auth/logout',
    {
      method: 'POST',
      headers: bearerForLogout ? { Authorization: `Bearer ${bearerForLogout}` } : undefined,
    },
    false
  );
}

export async function fetchEvents(includePast = false): Promise<EventItem[]> {
  const query = includePast ? '?includePast=true' : '';
  const data = await request<{ events: EventItem[] }>(`/events${query}`);
  return data.events;
}

export async function searchEvents(params: EventSearchParams): Promise<EventItem[]> {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && String(value).trim() !== '') {
      qs.set(key, String(value).trim());
    }
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const data = await request<{ events: EventItem[] }>(`/events/search${suffix}`);
  return data.events;
}

export async function createEvent(payload: CreateEventPayload): Promise<EventItem> {
  const data = await request<{ event: EventItem }>('/events', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.event;
}

export async function updateEvent(
  id: string,
  payload: Partial<CreateEventPayload>
): Promise<EventItem> {
  const data = await request<{ event: EventItem }>(`/events/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return data.event;
}

export async function deleteEvent(id: string): Promise<void> {
  await request<{ message: string }>(`/events/${id}`, {
    method: 'DELETE',
  });
}

export async function addEventSeats(id: string, seats: number): Promise<EventItem> {
  const data = await request<{ event: EventItem }>(`/events/${id}/add-seats`, {
    method: 'POST',
    body: JSON.stringify({ seats }),
  });
  return data.event;
}

export async function bookTickets(
  eventId: string,
  tickets: number
): Promise<{ booking: Omit<BookingItem, 'event'>; seatsAvailable: number }> {
  return request<{ booking: Omit<BookingItem, 'event'>; seatsAvailable: number }>(
    `/events/${eventId}/book`,
    {
      method: 'POST',
      body: JSON.stringify({ tickets }),
    }
  );
}

export async function fetchMyBookings(): Promise<BookingItem[]> {
  const data = await request<{ bookings: BookingItem[] }>('/bookings/me');
  return data.bookings;
}

export async function cancelBooking(
  bookingId: string
): Promise<{ booking: Omit<BookingItem, 'event'>; seatsAvailable: number }> {
  return request<{ booking: Omit<BookingItem, 'event'>; seatsAvailable: number }>(
    `/bookings/${bookingId}/cancel`,
    {
      method: 'POST',
    }
  );
}

export async function fetchPublicEvents(): Promise<EventItem[]> {
  const data = await request<{ events: EventItem[] }>('/public/events', {}, false);
  return data.events;
}

export async function fetchProfileApi(): Promise<UserProfile> {
  const data = await request<{ user: UserProfile }>('/auth/me');
  return data.user;
}

export async function updateProfileApi(payload: UpdateProfilePayload): Promise<UserProfile> {
  const data = await request<{ user: UserProfile }>('/auth/me', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return data.user;
}

export async function fetchAdminDashboard(): Promise<AdminDashboardData> {
  return request<AdminDashboardData>('/admin/dashboard');
}
