# System Architecture — Event Ticket Booking System

## 1. Architectural Overview

The application is structured as a modular full-stack TypeScript monorepo with a strict separation between the **Backend REST API** (`backend/`), **PostgreSQL 17** (`docker-compose.yml`), and the **Frontend SPA** (`frontend/`).

```
┌──────────────────────────────────────────────────────────┐
│                  Frontend SPA (React 19)                 │
│  Pages ─▶ AuthContext ─▶ Typed API Client (fetch + JWT)  │
└────────────────────────────┬─────────────────────────────┘
                             │ HTTP / JSON (REST)
                             ▼
┌──────────────────────────────────────────────────────────┐
│                 Express 4 REST API Layer                 │
│  Helmet / CORS ─▶ Zod Validation ─▶ JWT Auth Middleware  │
│  Routes ─▶ Controllers ─▶ Services ─▶ Repositories       │
└────────────────────────────┬─────────────────────────────┘
                             │ Parameterized SQL ($1, $2) + FOR UPDATE
                             ▼
┌──────────────────────────────────────────────────────────┐
│                PostgreSQL 17 (pg.Pool)                   │
│     Tables: users, events, bookings (Foreign Keys ON)    │
└──────────────────────────────────────────────────────────┘
```

## 2. Layered Backend Design & SOLID Principles

- **Single Responsibility Principle (SRP)**:
  - **Routes** (`src/routes/`) define URL paths, middleware wiring, and Zod request schemas.
  - **Controllers** (`src/controllers/`) await service methods and map results to HTTP status codes.
  - **Services** (`src/services/`) enforce domain invariants (unique event codes, price snapshots, role rules, date validations).
  - **Repositories** (`src/repositories/`) encapsulate parameterized PostgreSQL queries, transactions, and row mapping.
- **Dependency Inversion Principle (DIP)**:
  - Services depend on async repository interfaces (`IUserRepository`, `IEventRepository`, `IBookingRepository`, `IAdminRepository`) in `src/repositories/interfaces.ts` rather than concrete PostgreSQL classes, enabling fast isolated unit tests alongside schema-isolated real PostgreSQL integration tests.
- **Role-Segmented Frontend Experiences**:
  - **Attendee Interface**: Sticky `Navbar` with profile dropdown (`My Profile`, `My Bookings`, `Sign Out`) and upcoming booking alerts, `DashboardPage` with hero photography, category chips, sorting, and grid/list toggles, `MyBookingsPage` with status tabs (`Upcoming`, `Completed`, `Cancelled`), and `ProfilePage` (`/profile`) displaying real booking metrics and account settings backed by `GET`/`PATCH /api/auth/me`.
  - **Admin SaaS Dashboard** (`AdminDashboardPage`, `AdminCharts`, `AdminEventsSection`): Collapsible sidebar workspace exposing `Overview`, `Event Management`, `Booking Management`, `Attendees`, `Analytics`, and `Profile and Settings` driven by real PostgreSQL aggregates from `GET /api/admin/dashboard`.
- **Centralized Error Hierarchy** (`src/domain/errors.ts` + `src/middleware/error.middleware.ts`):
  - Typed domain exceptions (`ValidationError` 400, `UnauthorizedError` 401, `ForbiddenError` 403, `NotFoundError` 404, `ConflictError` 409, `TooManyRequestsError` 429) alongside PostgreSQL SQLSTATE codes (`22P02`, `23503`, `23505`, `23514`), malformed JSON (`400`), and payload size overflow (`413`) map deterministically to structured JSON error payloads carrying `requestId` without leaking stack traces or SQL.

## 3. Database Schema & Integrity

Migrations in `src/db/migrations.ts` enforce relational integrity in PostgreSQL:
- **`users`**: `id`, `name`, `email` (unique index on `LOWER(email)`), `password_hash`, `role` (`CHECK IN ('user', 'admin')`), `is_active`, `token_version`, `created_at`, `updated_at`.
- **`events`**: `id`, `event_code` (unique index on `LOWER(event_code)`), `name`, `venue`, `category`, `date_time` (`TIMESTAMPTZ`), `ticket_price` (`CHECK >= 0`), `total_seats` (`CHECK >= 1`), `seats_available` (`CHECK >= 0 AND seats_available <= total_seats`), `status` (`CHECK IN ('scheduled', 'cancelled')`), `created_at`, `updated_at`.
- **`bookings`**: `id`, `user_id` (`FK -> users ON DELETE CASCADE`), `event_id` (`FK -> events ON DELETE RESTRICT`), `tickets` (`CHECK >= 1`), `total_price` (`CHECK >= 0`), `status` (`CHECK IN ('confirmed', 'cancelled')`), `booked_at`, `cancelled_at`.
- **`booking_idempotency_keys`**: composite `(user_id, idempotency_key)` deduplicating retries/double-clicks inside transactions.

## 4. Concurrency Safety (`SELECT ... FOR UPDATE` & Advisory Locks)

- Event updates (`updateAtomic`), event cancellation (`cancelEventAtomic`), seat additions (`addSeatsAtomic`), ticket booking (`bookTicketsAtomic`), and booking cancellation (`cancelBookingAtomic`) run inside `BEGIN ... COMMIT` transactions managed by `DatabaseManager.runInTransaction`.
- **Booking & Idempotency**: When `Idempotency-Key` is provided, acquires `pg_advisory_xact_lock(hashtext(userId), hashtext(key))` before checking `booking_idempotency_keys` (rejecting mismatched parameters with `409`, replaying identical requests safely). Locks the event row with `FOR UPDATE`, rejects cancelled (`409`) or started (`400`) events, enforces capacity bounds (`seats_available >= tickets`), and inserts the price snapshot booking + idempotency key atomically.
- **Cancellation**: Locks the booking row (`FOR UPDATE`), verifies ownership and status `'confirmed'`, locks the event row (`FOR UPDATE`), rejects cancelled (`409`) or started (`400`) events, prevents capacity overflow (`seats_available + tickets <= total_seats`), updates the booking with `WHERE id = $2 AND status = 'confirmed'`, and restores seats to the locked event row.
- **Event Modification & Deletion**: `PUT /api/events/:id` locks the event row and verifies `total_seats >= confirmed_tickets`; `DELETE /api/events/:id` rejects deleting events with existing booking records (`409` + `ON DELETE RESTRICT`), whereas `POST /api/events/:id/cancel` atomically transitions both the event and active bookings cleanly.

## 5. Security & Production Controls

- **Password Hashing & Policy**: `bcryptjs` salted hashes; timing-equalized dummy hash comparison on unknown emails; enforces `8–72` UTF-8 bytes with upper, lower, and numeric complexity; rejects HTML angle brackets/control chars on plain text inputs.
- **Privilege Escalation Prevention**: Public `POST /api/auth/register` always assigns `role = 'user'`, ignoring client-supplied roles or IDs; admin-only flags (`includePast`, `includeCancelled`) are server-enforced by role.
- **Authentication, Revocation & Rate Limiting**: `requireAuth` (`authenticateToken`) verifies HS256 JWT signature/expiry and validates live DB user existence, `is_active`, and `token_version` (supporting instant revocation via `POST /api/auth/logout`). `/api/auth/login` and `/api/auth/register` are protected by fixed-window rate limiting (`429` + `Retry-After`).
- **Observability & Graceful Lifecycle**: `X-Request-Id` correlation headers, structured JSON access/error logs free of credentials or tokens, DB-backed `/api/health` readiness checks, `100kb` payload caps, multi-origin CORS allowlisting, production seed isolation (`NODE_ENV=production` disables demo/sample fixtures), and timed graceful shutdown.
- **SQL Injection & Pattern Safety**: All queries use numbered PostgreSQL parameters (`$1`, `$2`, ...); sort keys map strictly via whitelisted dictionaries; search filters escape `\`, `%`, and `_` before `ILIKE ... ESCAPE '\'`.
