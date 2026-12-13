# REST API Documentation — EventPass

Base URL: `http://localhost:4000/api` (proxied via `/api` in Vite dev server)

Every request/response carries an `X-Request-Id` correlation header. Authenticated routes require `Authorization: Bearer <jwt>`.

---

## Standard Error Format

```json
{
  "error": {
    "code": "CONFLICT",
    "message": "Insufficient seats available: requested 5, available 2",
    "requestId": "9f2a31b4-..."
  }
}
```

| Status | Error Code | When Returned |
| :--- | :--- | :--- |
| `400` | `VALIDATION_ERROR` | Invalid JSON, Zod body/query/param validation error, past event booking/cancel |
| `401` | `UNAUTHORIZED` | Missing/expired/tampered JWT, reused/expired refresh cookie, logged-out session, disabled or deleted account |
| `403` | `FORBIDDEN` | Non-admin hitting admin endpoint, cancelling another user's booking, or cross-origin CSRF rejection |
| `404` | `NOT_FOUND` | Nonexistent event, booking, or unmatched endpoint |
| `409` | `CONFLICT` | Duplicate email/eventCode, insufficient seats, capacity < reserved, booked event delete, cancelled event booking, mismatched `Idempotency-Key` |
| `413` | `PAYLOAD_TOO_LARGE` | Request body exceeds `100kb` limit |
| `429` | `RATE_LIMIT_EXCEEDED` | Auth endpoint rate limit exceeded (`Retry-After` header set) |
| `500` | `INTERNAL_SERVER_ERROR` | Unexpected failure (internals/SQL/stack traces never leaked) |
| `503` | `SERVICE_UNAVAILABLE` | Health probe failed due to database unavailability |

---

## 1. Health & Public Endpoints

### `GET /api/health`
Verifies active PostgreSQL connectivity (`SELECT 1`).

**200 OK**
```json
{ "status": "ok" }
```

### `GET /api/public/events`
Supports optional `sortBy` (`dateTime | ticketPrice | name | seatsAvailable`), `sortOrder` (`asc | desc`), `page`, and `limit`. Only returns `status = 'scheduled'` and `dateTime > now`.

**200 OK**
```json
{
  "events": [
    {
      "id": "evt-1",
      "eventCode": "CON-2027-SYMPH",
      "name": "Midnight Symphony Live",
      "venue": "Grand Philharmonic Hall",
      "category": "concert",
      "dateTime": "2027-06-20T19:00:00.000Z",
      "ticketPrice": 89,
      "totalSeats": 120,
      "seatsAvailable": 120,
      "status": "scheduled",
      "createdAt": "2026-12-13T05:00:00.000Z",
      "updatedAt": "2026-12-13T05:00:00.000Z"
    }
  ],
  "pagination": {
    "total": 1,
    "page": 1,
    "limit": 1,
    "totalPages": 1
  }
}
```

---

## 2. Authentication & Session Management

- **Access Tokens**: Short-lived HS256 JWTs (`JWT_EXPIRES_IN`, default `15m`) kept exclusively in frontend memory and sent via `Authorization: Bearer <token>`.
- **Refresh Tokens**: Opaque random secrets delivered solely inside `HttpOnly; SameSite=Lax; Path=/api/auth` (`Secure` in production / `COOKIE_SECURE=true`) cookies (`ep_refresh_token`) and stored SHA-256 hashed in `refresh_sessions` (`REFRESH_TOKEN_EXPIRES_DAYS`, default `7`).
- **Cache & CSRF Protection**: `/api/auth/*`, `/api/events/*`, `/api/bookings/*`, and `/api/admin/*` return `Cache-Control: no-store, no-cache, must-revalidate, private`, and cookie auth state transitions enforce `Origin`/`Referer` allowlist verification (`403 FORBIDDEN`).
- Rate-limited on `POST /api/auth/register`, `POST /api/auth/login` (`AUTH_RATE_LIMIT_MAX`), and `POST /api/auth/refresh`.

### `POST /api/auth/register`
Registers a new attendee (`role` is always `'user'`), sets `ep_refresh_token` HttpOnly cookie, and returns `{ user, token, accessToken, expiresIn }`. Passwords must be `8–72` UTF-8 bytes with uppercase, lowercase, and digit characters.

**Request**
```json
{
  "name": "Jane Doe",
  "email": "jane@example.com",
  "password": "StrongPassword123"
}
```

**201 Created**
```json
{
  "user": {
    "id": "u-123",
    "name": "Jane Doe",
    "email": "jane@example.com",
    "role": "user",
    "isActive": true,
    "createdAt": "2026-12-13T06:00:00.000Z"
  },
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "accessToken": "eyJhbGciOiJIUzI1NiIs...",
  "expiresIn": "15m"
}
```

### `POST /api/auth/login`
Authenticates user credentials, issues an independent device `family_id` in `refresh_sessions`, sets `ep_refresh_token` HttpOnly cookie, and returns `{ user, token, accessToken, expiresIn }`.

**Request**
```json
{
  "email": "jane@example.com",
  "password": "StrongPassword123"
}
```
**200 OK**: Same `{ user, token, accessToken, expiresIn }` payload plus `Set-Cookie: ep_refresh_token=...; HttpOnly; SameSite=Lax; Path=/api/auth`.

### `POST /api/auth/refresh` *(Cookie + CSRF Origin Guard)*
Rotates the `ep_refresh_token` cookie atomically via `FOR UPDATE`, coalescing concurrent in-flight requests for the same token and revoking the entire device `family_id` (`401`) if a previously rotated token is replayed sequentially.

**200 OK**: `{ user, token, accessToken, expiresIn }` with rotated `Set-Cookie: ep_refresh_token=...`.

### `POST /api/auth/logout` *(CSRF Origin Guard)*
Revokes the current device session family (from `ep_refresh_token` cookie and/or Bearer `sid`) without disturbing the user's other devices, and clears `ep_refresh_token`.

**200 OK**
```json
{ "message": "Logged out successfully" }
```

### `POST /api/auth/logout-all` *(Protected + CSRF Origin Guard)*
Increments `token_version` and revokes every active row in `refresh_sessions` for the authenticated user across all devices, clearing `ep_refresh_token`.

**200 OK**
```json
{ "message": "Logged out from all devices" }
```

### `GET /api/auth/me` & `PATCH /api/auth/me` *(Protected)*
**`PATCH` Request**
```json
{
  "name": "Jane M. Doe",
  "currentPassword": "StrongPassword123",
  "newPassword": "UpdatedPassword456"
}
```
**200 OK**: `{ "user": { ... } }`

---

## 3. Event Management

### `GET /api/events` & `GET /api/events/search` *(Protected)*
- Buyers see only upcoming `'scheduled'` events (`includePast` and `includeCancelled` are strictly restricted to `'admin'`).
- Supports `name`, `venue`, `category`, `startDate`, `endDate`, `minPrice`, `maxPrice`, `sortBy`, `sortOrder`, `page`, `limit`.

### `POST /api/events` *(Admin)*
Requires `dateTime > now` and `seatsAvailable >= 1`.

**Request**
```json
{
  "eventCode": "TECH-2027-01",
  "name": "Systems Summit",
  "venue": "Metro Hall",
  "category": "conference",
  "dateTime": "2027-09-10T09:00:00.000Z",
  "ticketPrice": 199.5,
  "seatsAvailable": 250
}
```
**201 Created**: `{ "event": { ..., "totalSeats": 250, "status": "scheduled" } }`

### `PUT /api/events/:id` *(Admin)*
Locked via `SELECT ... FOR UPDATE`. Supports updating event metadata, `ticketPrice`, `seatsAvailable`, or `totalSeats`. Rejects reducing `totalSeats` below confirmed reserved tickets (`409`) and rejects modifying cancelled or past events (`409`).

### `POST /api/events/:id/cancel` *(Admin)*
Atomically marks the event `'cancelled'`, transitions active confirmed bookings to `'cancelled'`, and restores `seatsAvailable = totalSeats`.

**200 OK**
```json
{
  "event": { "id": "evt-1", "status": "cancelled", "seatsAvailable": 250, "...": "..." },
  "cancelledBookingsCount": 4
}
```

### `DELETE /api/events/:id` *(Admin)*
Deletes unbooked events (`200 { "message": "Event deleted successfully", "id": "..." }`). Rejects deletion with `409 Conflict` when bookings exist (enforced in both service/repository and `ON DELETE RESTRICT` FK).

### `POST /api/events/:id/add-seats` *(Admin)*
**Request**: `{ "seats": 50 }` (`1..100000`) -> Atomically increments both `total_seats` and `seats_available` on active scheduled events (`200 { "event": { ... } }`).

---

## 4. Ticket Bookings & Concurrency

### `POST /api/events/:id/book` *(Protected)*
Optional header: `Idempotency-Key: <1..128 safe chars>`.

**Request**
```json
{ "tickets": 2 }
```

**201 Created** (or **200 OK** on idempotent replay)
```json
{
  "booking": {
    "id": "b-1",
    "userId": "u-123",
    "eventId": "evt-1",
    "tickets": 2,
    "totalPrice": 178,
    "status": "confirmed",
    "bookedAt": "2026-12-13T06:10:00.000Z",
    "cancelledAt": null
  },
  "seatsAvailable": 118
}
```

### `GET /api/bookings/me` *(Protected)*
Optional query: `?page=1&limit=20`. Returns `{ "bookings": [ ... ], "pagination": { ... } }`.

### `POST /api/bookings/:id/cancel` *(Protected, Owner only)*
Atomically locks booking + event rows (`FOR UPDATE`), verifies ownership (`403`), non-cancelled status (`409`), unstarted scheduled event (`400`/`409`), capacity upper bound (`seatsAvailable + tickets <= totalSeats`, `409`), marks booking `'cancelled'`, and restores seats.

---

## 5. Admin Analytics

### `GET /api/admin/dashboard` *(Admin)*
Returns real PostgreSQL aggregations (`summary`, `categoryDistribution`, `bookingTrends`, `eventBookingStats`, `bookings`, `attendees`).

