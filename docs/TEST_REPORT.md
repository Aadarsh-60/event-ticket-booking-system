# Test Report — Event Ticket Booking System

Generated after redesigning the Login and Registration authentication pages with local WebP event photography, updating `AuthPages` TDD specs, and verifying all backend and frontend suites against PostgreSQL 17.

## 1. Summary

| Suite | Command | Test Files | Tests Passed | Status |
| :--- | :--- | :---: | :---: | :---: |
| **Backend (Unit + Integration + Concurrency)** | `cd backend && npm run test:coverage` | 12 | 63 / 63 | PASSED |
| **Backend Typecheck & Build** | `cd backend && npm run typecheck && npm run build` | — | — | PASSED |
| **Frontend (Component & Page RTL)** | `cd frontend && npm test` | 8 | 22 / 22 | PASSED |
| **Frontend Typecheck & Production Build** | `cd frontend && npm run typecheck && npm run build` | — | — | PASSED |

**Total Automated Tests Passed: 85 / 85 (100%)**

---

## 2. Backend Test Suite Breakdown (`vitest run --coverage`)

Integration tests execute in parallel against real **PostgreSQL 17** using isolated per-suite schemas (`test_<uuid>`) provisioned and dropped automatically by `tests/helpers/test-db.ts`.

- **Unit Tests**
  - `tests/unit/errors-and-config.test.ts` — **5 passed**: Domain HTTP error hierarchy (`400`, `401`, `403`, `404`, `409`), PostgreSQL `DATABASE_URL` validation, rejection of `:memory:` / non-PostgreSQL URLs and weak production JWT secrets.
  - `tests/unit/auth.middleware.test.ts` — **4 passed**: `requireAuth` Bearer token parsing/rejection and `requireAdmin` role enforcement (`401` / `403`).
  - `tests/unit/auth.service.test.ts` — **4 passed**: Password hashing, case-insensitive duplicate email conflict, login verification, JWT verification/tamper rejection.
  - `tests/unit/event.service.test.ts` — **5 passed**: Normalization of `eventCode`/category/UTC timestamps, unique code enforcement on create and update (allowing own code), missing event handling, invalid price/date search range validation.
  - `tests/unit/booking.service.test.ts` — **6 passed**: Ticket price snapshot preservation across later price edits, invalid ticket counts (`0`, negative, floats), insufficient seats rejection, past event rejection, admin `addSeats` validation, owner-only cancellation, and double-cancel prevention.

- **Integration & Concurrency Tests (Real PostgreSQL 17)**
  - `tests/integration/db.test.ts` — **5 passed**: PostgreSQL pool connectivity & persistence across pool instances, non-PostgreSQL URL rejection, idempotent migrations, unique case-insensitive indexes (`LOWER(email)`, `LOWER(event_code)`), `CHECK`/FK constraints, async `ROLLBACK` on transaction failure.
  - `tests/integration/auth.routes.test.ts` — **8 passed**: `POST /api/auth/register` and `POST /api/auth/login`, role escalation prevention, case-insensitive duplicate rejection, Zod input validation, malformed JSON handling, and `GET`/`PATCH /api/auth/me` profile & password update validation.
  - `tests/integration/event.routes.test.ts` — **9 passed**: Protected route enforcement (`401`), admin-only enforcement (`403`), CRUD lifecycle, unique `eventCode` conflict (`409`), upcoming-only filtering, multi-criteria `ILIKE` search (`name`, `venue`, `category`, date range, price range), `LIKE` wildcard escaping (`%`, `_`).
  - `tests/integration/booking.routes.test.ts` — **11 passed**: End-to-end booking flow, price snapshot, invalid/excess ticket rejection leaving `seatsAvailable` unchanged, past-event rejection, admin `add-seats`, user-scoped `GET /api/bookings/me`, owner-only cancellation, started-event cancellation rejection, **parallel booking race-condition test (4 concurrent requests for 2 tickets on 5 seats -> 2 succeed, 2 conflict, 1 seat left via `FOR UPDATE`)**, and **concurrent double-cancellation race-condition test (1 succeeds, 1 conflicts, seats restored once)**.
  - `tests/integration/seed.test.ts` — **1 passed**: Idempotent admin, demo user, and sample upcoming events seeding.
  - `tests/integration/app.test.ts` — **3 passed**: `GET /api/health` probe, 404 unmatched endpoint handling, search query validation (`400`), and public read-only `GET /api/public/events` catalog excluding past events while keeping `GET /api/events` protected (`401`).
  - `tests/integration/admin.routes.test.ts` — **2 passed**: `GET /api/admin/dashboard` authentication (`401`) and admin role enforcement (`403`), plus real PostgreSQL aggregation accuracy for `summary`, `categoryDistribution`, `bookingTrends`, `bookings`, and `attendees`.

### Backend Code Coverage (`v8`)

| Area | % Statements | % Branch | % Functions | % Lines |
| :--- | :---: | :---: | :---: | :---: |
| **All Files** | **93.42%** | **80.82%** | **99.11%** | **93.42%** |
| `src/app.ts` | 97.18% | 66.66% | 100.00% | 97.18% |
| `src/config/env.ts` | 93.18% | 63.63% | 100.00% | 93.18% |
| `src/db/` | 98.72% | 66.66% | 100.00% | 98.72% |
| `src/domain/errors.ts` | 100.00% | 100.00% | 100.00% | 100.00% |
| `src/routes/` | 100.00% | 94.44% | 100.00% | 100.00% |
| `src/services/` | 94.00% | 87.12% | 100.00% | 94.00% |
| `src/repositories/` | 92.01% | 79.78% | 96.77% | 92.01% |
| `src/controllers/` | 85.71% | 73.58% | 100.00% | 85.71% |
| `src/middleware/` | 85.57% | 91.17% | 100.00% | 85.57% |

---

## 3. Frontend Test Suite Breakdown (`vitest run` + React Testing Library)

- `tests/EventCard.test.tsx` — **3 passed**: Event metadata rendering & Book trigger, disabled `"Sold Out"` state when `seatsAvailable === 0`, disabled `"Already Started"` state for past events.
- `tests/AuthPages.test.tsx` — **3 passed**: Split-screen photography rendering (`/images/auth-login-bg.webp`, `/images/auth-register-bg.webp`), password visibility toggle without breaking label queries, demo account autofill, `?event=` redirect notice preservation, compact embedded mode, password-confirmation validation, and login/registration API submission + error alert rendering.
- `tests/DashboardSearch.test.tsx` — **1 passed**: Upcoming events loading, search filter submission, BookingModal ticket quantity booking, and live seat count update.
- `tests/MyBookingsPage.test.tsx` — **1 passed**: Rendering confirmed/cancelled/past bookings, displaying `"Cancel Booking"` strictly on confirmed upcoming bookings, and cancelling on click.
- `tests/AdminEventsPage.test.tsx` — **1 passed**: Admin table loading, adding seats modal flow, and delete confirmation flow.
- `tests/LandingPage.test.tsx` — **6 passed**: Sticky public navbar links, split hero with embedded login & demo quick-fill buttons, platform highlights, real public event cards with category imagery, category filtering & search empty state, error retry flow, Discover-Book-Attend steps, FAQ accordion, and Contact Us validation.
- `tests/AttendeeExperience.test.tsx` — **4 passed**: Attendee `Navbar` profile dropdown (`My Profile`, `My Bookings`, `Sign Out`), `DashboardPage` category filter pills, sorting, and list/grid view switching, `MyBookingsPage` `Upcoming` / `Completed` / `Cancelled` tabs, and `ProfilePage` real booking stats & profile name update.
- `tests/AdminDashboardPage.test.tsx` — **3 passed**: Collapsible admin sidebar navigation, real KPI summary cards & `Booking Trends` / `Category Distribution` charts, navigation across `Event Management` (pagination & search), `Booking Management`, `Attendees`, `Analytics`, `Profile and Settings`, and `Sign Out`, plus error recovery retry.
