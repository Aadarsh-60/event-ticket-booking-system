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
  - Typed domain exceptions (`ValidationError` 400, `UnauthorizedError` 401, `ForbiddenError` 403, `NotFoundError` 404, `ConflictError` 409) map deterministically to structured JSON error payloads without leaking stack traces.

## 3. Database Schema & Integrity

Migrations in `src/db/migrations.ts` enforce relational integrity in PostgreSQL:
- **`users`**: `id`, `name`, `email` (unique index on `LOWER(email)`), `password_hash`, `role` (`CHECK IN ('user', 'admin')`), `created_at` (`TIMESTAMPTZ`).
- **`events`**: `id`, `event_code` (unique index on `LOWER(event_code)`), `name`, `venue`, `category`, `date_time` (`TIMESTAMPTZ`), `ticket_price` (`CHECK >= 0`), `seats_available` (`CHECK >= 0`), `created_at`, `updated_at`.
- **`bookings`**: `id`, `user_id` (`FK -> users ON DELETE CASCADE`), `event_id` (`FK -> events ON DELETE CASCADE`), `tickets` (`CHECK >= 1`), `total_price` (`CHECK >= 0`), `status` (`CHECK IN ('confirmed', 'cancelled')`), `booked_at`, `cancelled_at`.

## 4. Concurrency Safety (`SELECT ... FOR UPDATE`)

- Ticket booking (`bookTicketsAtomic`) and booking cancellation (`cancelBookingAtomic`) run inside `BEGIN ... COMMIT` transactions managed by `DatabaseManager.runInTransaction`.
- **Booking**: Locks the target event row with `SELECT ... FROM events WHERE id = $1 FOR UPDATE`, verifies `date_time > now` and `seats_available >= tickets`, executes a guarded `UPDATE events SET seats_available = seats_available - $1 ... WHERE id = $3 AND seats_available >= $1`, and inserts the booking record atomically.
- **Cancellation**: Locks the booking row with `FOR UPDATE`, verifies ownership, status `'confirmed'`, and `event.date_time > now`, updates the booking with `WHERE id = $2 AND status = 'confirmed'`, and restores seats to the locked event row.

## 5. Security Controls

- **Password Hashing**: `bcryptjs` salted hashes; timing-equalized dummy hash comparison on unknown emails during login.
- **Privilege Escalation Prevention**: Public `POST /api/auth/register` always assigns `role = 'user'`, ignoring any client-supplied role.
- **Authentication & Authorization**: Bearer JWT verification (`requireAuth`) and strict admin guard (`requireAdmin`) on event creation, update, deletion, and seat replenishment. Ownership verification ensures only the booking creator can cancel a booking.
- **SQL Injection & Pattern Safety**: All queries use numbered PostgreSQL parameters (`$1`, `$2`, ...); search filters escape `\`, `%`, and `_` before `ILIKE ... ESCAPE '\'`.
