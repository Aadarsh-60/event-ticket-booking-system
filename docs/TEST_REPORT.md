# Test Report — Event Ticket Booking System

Generated after full backend and frontend implementation and verification.

## 1. Summary

| Suite | Command | Test Files | Tests Passed | Status |
| :--- | :--- | :---: | :---: | :---: |
| **Backend (Unit + Integration + Concurrency)** | `cd backend && npm run test:coverage` | 11 | 59 / 59 | PASSED |
| **Backend Typecheck & Build** | `cd backend && npm run typecheck && npm run build` | — | — | PASSED |
| **Frontend (Component & Page RTL)** | `cd frontend && npm test` | 5 | 8 / 8 | PASSED |
| **Frontend Typecheck & Production Build** | `cd frontend && npm run typecheck && npm run build` | — | — | PASSED |

**Total Automated Tests Passed: 67 / 67 (100%)**

---

## 2. Backend Test Suite Breakdown (`vitest run --coverage`)

- **Unit Tests**
  - `tests/unit/errors-and-config.test.ts` — **5 passed**: Domain HTTP error hierarchy (`400`, `401`, `403`, `404`, `409`), environment validation, rejection of `:memory:` SQLite paths and weak production JWT secrets.
  - `tests/unit/auth.middleware.test.ts` — **4 passed**: `requireAuth` Bearer token parsing/rejection and `requireAdmin` role enforcement (`401` / `403`).
  - `tests/unit/auth.service.test.ts` — **4 passed**: Password hashing, case-insensitive duplicate email conflict, login verification, JWT verification/tamper rejection.
  - `tests/unit/event.service.test.ts` — **5 passed**: Normalization of `eventCode`/category/UTC timestamps, unique code enforcement on create and update (allowing own code), missing event handling, invalid price/date search range validation.
  - `tests/unit/booking.service.test.ts` — **6 passed**: Ticket price snapshot preservation across later price edits, invalid ticket counts (`0`, negative, floats), insufficient seats rejection, past event rejection, admin `addSeats` validation, owner-only cancellation, and double-cancel prevention.

- **Integration & Concurrency Tests (Real File-Based SQLite)**
  - `tests/integration/db.test.ts` — **5 passed**: Persistent SQLite disk storage across connection reopen, `:memory:` rejection, idempotent migrations, SQLite check/unique/FK constraints, transactional rollback on failure.
  - `tests/integration/auth.routes.test.ts` — **7 passed**: `POST /api/auth/register` and `POST /api/auth/login`, role escalation prevention, case-insensitive duplicate rejection, Zod input validation, malformed JSON handling.
  - `tests/integration/event.routes.test.ts` — **9 passed**: Protected route enforcement (`401`), admin-only enforcement (`403`), CRUD lifecycle, unique `eventCode` conflict (`409`), upcoming-only filtering, multi-criteria search (`name`, `venue`, `category`, date range, price range), `LIKE` wildcard escaping (`%`, `_`).
  - `tests/integration/booking.routes.test.ts` — **11 passed**: End-to-end booking flow, price snapshot, invalid/excess ticket rejection leaving `seatsAvailable` unchanged, past-event rejection, admin `add-seats`, user-scoped `GET /api/bookings/me`, owner-only cancellation, started-event cancellation rejection, **parallel booking race-condition test (4 concurrent requests for 2 tickets on 5 seats -> 2 succeed, 2 conflict, 1 seat left)**, and **concurrent double-cancellation race-condition test (1 succeeds, 1 conflicts, seats restored once)**.
  - `tests/integration/seed.test.ts` — **1 passed**: Idempotent admin, demo user, and sample upcoming events seeding.
  - `tests/integration/app.test.ts` — **2 passed**: `GET /api/health` probe, 404 unmatched endpoint handling, search query validation (`400`).

### Backend Code Coverage (`v8`)

| Area | % Statements | % Branch | % Functions | % Lines |
| :--- | :---: | :---: | :---: | :---: |
| **All Files** | **93.30%** | **81.51%** | **98.94%** | **93.30%** |
| `src/app.ts` | 100.00% | 75.00% | 100.00% | 100.00% |
| `src/config/env.ts` | 91.66% | 65.21% | 100.00% | 91.66% |
| `src/db/` | 100.00% | 66.66% | 100.00% | 100.00% |
| `src/domain/errors.ts` | 100.00% | 100.00% | 100.00% | 100.00% |
| `src/routes/` | 100.00% | 93.33% | 100.00% | 100.00% |
| `src/services/` | 96.44% | 89.77% | 100.00% | 96.44% |
| `src/repositories/` | 88.73% | 77.02% | 96.00% | 88.73% |
| `src/controllers/` | 87.69% | 72.97% | 100.00% | 87.69% |
| `src/middleware/` | 85.57% | 91.17% | 100.00% | 85.57% |

---

## 3. Frontend Test Suite Breakdown (`vitest run` + React Testing Library)

- `tests/EventCard.test.tsx` — **3 passed**: Event metadata rendering & Book trigger, disabled `"Sold Out"` state when `seatsAvailable === 0`, disabled `"Already Started"` state for past events.
- `tests/AuthPages.test.tsx` — **2 passed**: Login submission + API error alert rendering, Registration submission.
- `tests/DashboardSearch.test.tsx` — **1 passed**: Upcoming events loading, search filter submission, BookingModal ticket quantity booking, and live seat count update.
- `tests/MyBookingsPage.test.tsx` — **1 passed**: Rendering confirmed/cancelled/past bookings, displaying `"Cancel Booking"` strictly on confirmed upcoming bookings, and cancelling on click.
- `tests/AdminEventsPage.test.tsx` — **1 passed**: Admin table loading, adding seats modal flow, and delete confirmation flow.

