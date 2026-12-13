# Test Report — Event Ticket Booking System

Generated after completing the senior production-hardening pass across authentication, session revocation, rate limiting, event lifecycle invariants, atomic idempotency keys, cancellation guards, structured logging, DB health checks, and verifying all unit, integration, concurrency, and frontend test suites against PostgreSQL 17.

## 1. Summary

| Suite | Command | Test Files | Tests Passed | Status |
| :--- | :--- | :---: | :---: | :---: |
| **Backend (Unit + Integration + Concurrency)** | `cd backend && npm run test:coverage` | 12 | 81 / 81 | PASSED |
| **Backend Typecheck & Build** | `cd backend && npm run typecheck && npm run build` | — | — | PASSED |
| **Frontend (Component & Page RTL)** | `cd frontend && npm test` | 8 | 22 / 22 | PASSED |
| **Frontend Typecheck & Production Build** | `cd frontend && npm run typecheck && npm run build` | — | — | PASSED |

**Total Automated Tests Passed: 103 / 103 (100%)**

---

## 2. Backend Test Suite Breakdown (`vitest run --coverage`)

Integration tests execute in parallel against real **PostgreSQL 17** using isolated per-suite schemas (`test_<uuid>`) provisioned and dropped automatically by `tests/helpers/test-db.ts`.

- **Unit Tests**
  - `tests/unit/errors-and-config.test.ts` — **5 passed**: Domain HTTP error hierarchy (`400`, `401`, `403`, `404`, `409`, `429`), PostgreSQL `DATABASE_URL` validation, rejection of `:memory:` / non-PostgreSQL URLs, and rejection of weak or default dev JWT secrets in production.
  - `tests/unit/auth.middleware.test.ts` — **5 passed**: Async `requireAuth` Bearer token parsing, live DB-backed session verification forwarding, revocation rejection (`401`), and `requireAdmin` role enforcement (`401` / `403`).
  - `tests/unit/auth.service.test.ts` — **5 passed**: Password hashing, case-insensitive duplicate email conflict, login verification, JWT verification/tamper rejection, and DB-backed `authenticateToken` / `logout` token revocation / disabled account blocking.
  - `tests/unit/event.service.test.ts` — **6 passed**: Normalization of `eventCode`/category/UTC timestamps, unique code enforcement on create and update, past-date & zero-capacity rejection, capacity reduction below reserved seats (`409`), deleting booked events blocked (`409`), cancelling events, and invalid price/date search range validation.
  - `tests/unit/booking.service.test.ts` — **7 passed**: Ticket price snapshot preservation across price edits, invalid ticket counts (`0`, negative, floats, `> 50` cap) & invalid `Idempotency-Key` rejection, insufficient seats rejection, past event rejection, admin `addSeats` validation, owner-only cancellation, and double-cancel prevention.

- **Integration & Concurrency Tests (Real PostgreSQL 17)**
  - `tests/integration/db.test.ts` — **6 passed**: PostgreSQL pool connectivity & persistence across pool instances, `ping()` health check, non-PostgreSQL URL rejection, idempotent migrations, unique case-insensitive indexes (`LOWER(email)`, `LOWER(event_code)`), `total_seats` & `seats_available <= total_seats` & `status` `CHECK` constraints, `ON DELETE RESTRICT` preventing physical deletion of booked events, and async `ROLLBACK` on transaction failure.
  - `tests/integration/auth.routes.test.ts` — **11 passed**: `POST /api/auth/register` & `/login`, role escalation prevention, uppercase/whitespace email normalization & concurrent duplicate registration race (`Promise.all` -> one `201`, one `409`), weak/73-byte/XSS input validation (`400`), `GET`/`PATCH /api/auth/me`, `POST /api/auth/logout` token invalidation, deleted/disabled user rejection (`401`), and `429 Too Many Requests` brute-force rate limit enforcement.
  - `tests/integration/event.routes.test.ts` — **11 passed**: Protected route enforcement (`401`), admin-only enforcement (`403`), CRUD lifecycle, past-date/zero-capacity/XSS creation validation (`400`), unique `eventCode` conflict (`409`), upcoming scheduled filtering, multi-criteria `ILIKE` search (`name`, `venue`, `category`, date range, price range), `LIKE` wildcard escaping (`%`, `_`), server-side sorting & pagination + invalid query rejection (`400`), non-admin isolation from `includePast`, invalid resource IDs (`400`), `totalSeats < reservedSeats` rejection (`409`), deleting booked events blocked (`409`), and `POST /api/events/:id/cancel` atomic cancellation.
  - `tests/integration/booking.routes.test.ts` — **17 passed**: End-to-end booking flow, backend price calculation ignoring spoofed prices/userIds, invalid/excess (`> 50`, integer overflow) ticket rejection leaving seats unchanged, past-event rejection, admin `add-seats`, `GET /api/bookings/me` pagination, owner-only cancellation, nonexistent/invalid booking IDs (`404`/`400`), capacity overflow guard on cancellation (`409`), started-event cancellation rejection, **concurrent `Idempotency-Key` retry deduplication & mismatched reuse (`409`)**, **two users racing for last seat (`1` wins, `1` conflicts)**, **same-user concurrent bookings capped accurately**, **parallel booking race-condition (`4` x `2` on `5` seats -> `2` succeed, `2` conflict, `1` left via `FOR UPDATE`)**, **concurrent double-cancellation race (`1` succeeds, `1` conflicts)**, and mid-transaction failure rollback.
  - `tests/integration/seed.test.ts` — **2 passed**: Idempotent non-production admin/demo/sample seeding, plus production safety rejecting weak/default admin passwords and never seeding hardcoded demo accounts.
  - `tests/integration/app.test.ts` — **4 passed**: DB-verified `GET /api/health` (`200` healthy / `503` DB outage), `404` unmatched endpoint, query validation (`400`), public `GET /api/public/events`, `X-Request-Id` generation & propagation, `100kb` payload size limit enforcement, and origin allowlist CORS behavior.
  - `tests/integration/admin.routes.test.ts` — **2 passed**: `GET /api/admin/dashboard` authentication (`401`) and admin role enforcement (`403`), plus real PostgreSQL aggregation accuracy for `summary`, `categoryDistribution`, `bookingTrends`, `bookings`, and `attendees`.

### Backend Code Coverage (`v8`)

| Area | % Statements | % Branch | % Functions | % Lines |
| :--- | :---: | :---: | :---: | :---: |
| **All Files** | **91.05%** | **81.07%** | **99.29%** | **91.05%** |
| `src/app.ts` | 96.52% | 73.33% | 100.00% | 96.52% |
| `src/config/env.ts` | 88.60% | 65.71% | 100.00% | 88.60% |
| `src/db/` | 93.06% | 85.41% | 100.00% | 93.06% |
| `src/domain/errors.ts` | 100.00% | 100.00% | 100.00% | 100.00% |
| `src/routes/` | 100.00% | 90.00% | 100.00% | 100.00% |
| `src/services/` | 93.52% | 88.72% | 100.00% | 93.52% |
| `src/repositories/` | 91.29% | 76.70% | 97.22% | 91.29% |
| `src/controllers/` | 86.20% | 71.21% | 100.00% | 86.20% |
| `src/middleware/` | 78.44% | 87.83% | 100.00% | 78.44% |

---

## 3. Frontend Test Suite Breakdown (`vitest run` + React Testing Library)

- `tests/EventCard.test.tsx` — **3 passed**: Event metadata rendering & Book trigger, disabled `"Sold Out"` state when `seatsAvailable === 0`, disabled `"Already Started"` state for past events.
- `tests/AuthPages.test.tsx` — **3 passed**: Split-screen photography rendering (`/images/auth-login-bg.webp`, `/images/auth-register-bg.webp`), password visibility toggle, demo account autofill, `?event=` redirect notice preservation, compact embedded mode, password-confirmation validation, and login/registration API submission + error alert rendering.
- `tests/DashboardSearch.test.tsx` — **1 passed**: Upcoming events loading, search filter submission, BookingModal ticket quantity booking, and live seat count update.
- `tests/MyBookingsPage.test.tsx` — **1 passed**: Rendering confirmed/cancelled/past bookings, displaying `"Cancel Booking"` strictly on confirmed upcoming bookings, and cancelling on click.
- `tests/AdminEventsPage.test.tsx` — **1 passed**: Admin table loading, adding seats modal flow, and delete confirmation flow.
- `tests/LandingPage.test.tsx` — **6 passed**: Sticky public navbar links, split hero with embedded login & demo quick-fill buttons, platform highlights, real public event cards with category imagery, category filtering & search empty state, error retry flow, Discover-Book-Attend steps, FAQ accordion, and Contact Us validation.
- `tests/AttendeeExperience.test.tsx` — **4 passed**: Attendee `Navbar` profile dropdown (`My Profile`, `My Bookings`, `Sign Out`), `DashboardPage` category filter pills, sorting, and list/grid view switching, `MyBookingsPage` `Upcoming` / `Completed` / `Cancelled` tabs, and `ProfilePage` real booking stats & profile name update.
- `tests/AdminDashboardPage.test.tsx` — **3 passed**: Collapsible admin sidebar navigation, real KPI summary cards & `Booking Trends` / `Category Distribution` charts, navigation across `Event Management` (pagination & search), `Booking Management`, `Attendees`, `Analytics`, `Profile and Settings`, and `Sign Out`, plus error recovery retry.
