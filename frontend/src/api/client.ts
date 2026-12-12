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

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) || '/api';

const TOKEN_STORAGE_KEY = 'etbs_auth_token';
const USER_STORAGE_KEY = 'etbs_auth_user';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredSession(token: string, userJson: string): void {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
  localStorage.setItem(USER_STORAGE_KEY, userJson);
}

export function clearStoredSession(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
}

export function getStoredUserRaw(): string | null {
  return localStorage.getItem(USER_STORAGE_KEY);
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  const isJson = response.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await response.json() : null;

  if (!response.ok) {
    const errObj = data?.error;
    const message =
      errObj?.details?.[0]?.message ||
      errObj?.message ||
      `Request failed with status ${response.status}`;
    throw new ApiError(response.status, errObj?.code || 'REQUEST_ERROR', message);
  }

  return data as T;
}

export async function loginApi(email: string, password: string): Promise<AuthResponse> {
  return request<AuthResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export async function registerApi(
  name: string,
  email: string,
  password: string
): Promise<AuthResponse> {
  return request<AuthResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name, email, password }),
  });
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
  const data = await request<{ events: EventItem[] }>('/public/events');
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
