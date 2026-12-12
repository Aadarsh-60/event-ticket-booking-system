# System Architecture — Event Ticket Booking System

## 1. Architectural Overview

The application is structured as a modular full-stack TypeScript monorepo with a strict separation between the **Backend REST API** (`backend/`) and the **Frontend SPA** (`frontend/`).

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
                             │ Parameterized SQL + BEGIN IMMEDIATE
                             ▼
┌──────────────────────────────────────────────────────────┐
│           Persistent SQLite Database (WAL Mode)          │
│     Tables: users, events, bookings (Foreign Keys ON)    │
└──────────────────────────────────────────────────────────┘
```

## 2. Layered Backend Design & SOLID Principles

- **Single Responsibility Principle (SRP)**:
  - **Routes** (`src/routes/`) define URL paths, middleware wiring, and Zod request schemas.
  - **Controllers** (`src/controllers/`) translate HTTP requests into service calls and HTTP status codes.
  - **Services** (`src/services/`) enforce domain invariants (unique event codes, price snapshots, role rules, date validations).
  - **Repositories** (`src/repositories/`) encapsulate SQL queries, transactions, and row mapping.
- **Dependency Inversion Principle (DIP)**:
  - Services depend on repository interfaces (`IUserRepository`, `IEventRepository`, `IBookingRepository`) in `src/repositories/interfaces.ts` rather than concrete SQLite classes, enabling fast isolated unit tests alongside real-SQLite integration tests.
- **Centralized Error Hierarchy** (`src/domain/errors.ts` + `src/middleware/error.middleware.ts`):
  - Typed domain exceptions (`ValidationError` 400, `UnauthorizedError` 401, `ForbiddenError` 403, `NotFoundError` 404, `ConflictError` 409) map deterministically to structured JSON error payloads without leaking stack traces.

## 3. Database Schema & Integrity

Migrations in `src/db/migrations.ts` enforce relational integrity at the database level:
- **`users`**: `id`, `name`, `email` (`UNIQUE COLLATE NOCASE`), `password_hash`, `role` (`CHECK IN ('user', 'admin')`), `created_at`.
- **`events`**: `id`, `event_code` (`UNIQUE COLLATE NOCASE`), `name`, `venue`, `category`, `date_time` (ISO-8601 UTC), `ticket_price` (`CHECK >= 0`), `seats_available` (`CHECK >= 0`), `created_at`, `updated_at`.
- **`bookings`**: `id`, `user_id` (`FK -> users`), `event_id` (`FK -> events`), `tickets` (`CHECK >= 1`), `total_price` (`CHECK >= 0`), `status` (`CHECK IN ('confirmed', 'cancelled')`), `booked_at`, `cancelled_at`.

## 4. Concurrency Safety

- SQLite is configured with `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, and `PRAGMA busy_timeout = 5000`.
- Ticket booking (`bookTicketsAtomic`) and booking cancellation (`cancelBookingAtomic`) run inside `BEGIN IMMEDIATE` transactions (`DatabaseManager.runInTransaction`).
- Seat deductions include a guarded conditional update (`WHERE id = ? AND seats_available >= ?`) and cancellations guard against double transitions (`WHERE id = ? AND status = 'confirmed'`), preventing overselling and duplicate seat restoration under concurrent requests.

## 5. Security Controls

- **Password Hashing**: `bcryptjs` salted hashes; timing-equalized dummy hash comparison on unknown emails during login.
- **Privilege Escalation Prevention**: Public `POST /api/auth/register` always assigns `role = 'user'`, ignoring any client-supplied role.
- **Authentication & Authorization**: Bearer JWT verification (`requireAuth`) and strict admin guard (`requireAdmin`) on event creation, update, deletion, and seat replenishment. Ownership verification ensures only the booking creator can cancel a booking.
- **SQL Injection & LIKE Wildcard Safety**: All queries are parameterized; search terms escape `\`, `%`, and `_` before `LIKE ... ESCAPE '\'`.

