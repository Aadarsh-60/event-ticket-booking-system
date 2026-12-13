# Test Report — Event Ticket Booking System

Generated after completing the full-stack authentication lifecycle, refresh token rotation, routing protection, and UI state management hardening pass, verified against live **PostgreSQL 17** and **React Testing Library (jsdom)**.

## 1. Summary

| Suite | Command | Test Files | Tests Passed | Status |
| :--- | :--- | :---: | :---: | :---: |
| **Backend (Unit + Integration + Concurrency)** | `cd backend && npm run test:coverage` | 12 | 92 / 92 | PASSED |
| **Backend Typecheck & Build** | `cd backend && npm run typecheck && npm run build` | — | — | PASSED |
| **Frontend (Unit, Interceptor, Routing, UI & RTL)** | `cd frontend && npx vitest run --maxWorkers=2` | 12 | 35 / 35 | PASSED |
| **Frontend Typecheck & Production Build** | `cd frontend && npm run typecheck && npm run build` | — | — | PASSED |

**Total Automated Tests Passed: 127 / 127 (100%)**

---

## 2. Backend Test Suite Breakdown (`vitest run --coverage`)

Integration tests execute in parallel against real **PostgreSQL 17** using isolated per-suite schemas (`test_<uuid>`) provisioned and dropped automatically by `tests/helpers/test-db.ts`.

- **Unit Tests**
  - `tests/unit/errors-and-config.test.ts` — **9 passed**: Domain HTTP error hierarchy (`400`, `401`, `403`, `404`, `409`, `429`), `AggregateError` startup formatting, PostgreSQL `DATABASE_URL` validation, cloud Postgres SSL selection (`resolvePoolSslConfig`), `15m` default access token TTL, bounded `REFRESH_TOKEN_EXPIRES_DAYS` (`1–90`), `COOKIE_SECURE` and `COOKIE_SAME_SITE` validation, and refresh cookie serialization & parsing.
  - `tests/unit/auth.middleware.test.ts` — **5 passed**: Async `requireAuth` Bearer token parsing, live DB-backed session verification forwarding, revocation rejection (`401`), and `requireAdmin` role enforcement (`401` / `403`).
  - `tests/unit/auth.service.test.ts` — **7 passed**: Password hashing, case-insensitive duplicate email conflict, login verification, JWT verification/tamper rejection, atomic refresh token issuance & rotation, concurrent in-flight refresh coalescing, reuse detection revoking entire session families, per-device isolation, expired refresh rejection, and `logoutAll` revocation.
  - `tests/unit/event.service.test.ts` — **6 passed**: Normalization of `eventCode`/category/UTC timestamps, unique code enforcement on create and update, past-date & zero-capacity rejection, capacity reduction below reserved seats (`409`), deleting booked events blocked (`409`), cancelling events, and invalid price/date search range validation.
  - `tests/unit/booking.service.test.ts` — **7 passed**: Ticket price snapshot preservation across price edits, invalid ticket counts (`0`, negative, floats, `> 50` cap) & invalid `Idempotency-Key` rejection, insufficient seats rejection, past event rejection, admin `addSeats` validation, owner-only cancellation, and double-cancel prevention.

- **Integration & Concurrency Tests (Real PostgreSQL 17)**
  - `tests/integration/db.test.ts` — **6 passed**: PostgreSQL pool connectivity & persistence across pool instances, `ping()` health check, non-PostgreSQL URL rejection, idempotent migrations, unique case-insensitive indexes (`LOWER(email)`, `LOWER(event_code)`), `total_seats` & `seats_available <= total_seats` & `status` `CHECK` constraints, `refresh_sessions` schema & FK/uniqueness constraints, `ON DELETE RESTRICT` preventing physical deletion of booked events, and async `ROLLBACK` on transaction failure.
  - `tests/integration/auth.routes.test.ts` — **16 passed**: Registration/login validation, role escalation prevention, uppercase/whitespace email normalization & concurrent duplicate registration race (`Promise.all` -> `201` / `409`), `GET`/`PATCH /api/auth/me`, disabled/deleted user blocking (`401`), `429` brute-force rate limits, HttpOnly `SameSite=Lax` & `SameSite=None; Secure` (`COOKIE_SAME_SITE=none`) refresh cookies (`refreshToken` omitted from JSON), `Cache-Control: no-store`, atomic `POST /api/auth/refresh` rotation & concurrent coalescing, reuse detection family revocation, per-device `/logout` vs cross-device `/logout-all`, CSRF `Origin`/`Referer` rejection (`403`), and session persistence across simulated backend restarts.
  - `tests/integration/event.routes.test.ts` — **11 passed**: Protected route enforcement (`401`), admin-only enforcement (`403`), CRUD lifecycle, past-date/zero-capacity/XSS creation validation (`400`), unique `eventCode` conflict (`409`), upcoming scheduled filtering, multi-criteria `ILIKE` search (`name`, `venue`, `category`, date range, price range), `LIKE` wildcard escaping (`%`, `_`), server-side sorting & pagination + invalid query rejection (`400`), non-admin isolation from `includePast`, invalid resource IDs (`400`), `totalSeats < reservedSeats` rejection (`409`), deleting booked events blocked (`409`), and `POST /api/events/:id/cancel` atomic cancellation.
  - `tests/integration/booking.routes.test.ts` — **17 passed**: End-to-end booking flow, backend price calculation ignoring spoofed prices/userIds, invalid/excess (`> 50`, integer overflow) ticket rejection, past-event rejection, admin `add-seats`, `GET /api/bookings/me` pagination, owner-only cancellation, nonexistent/invalid booking IDs (`404`/`400`), capacity overflow guard on cancellation (`409`), started-event cancellation rejection, **concurrent `Idempotency-Key` retry deduplication & mismatched reuse (`409`)**, **two users racing for last seat**, **same-user concurrent bookings capped**, **parallel booking race (`4 x 2` on `5` seats -> `2` succeed, `2` conflict)**, **concurrent double-cancellation race**, and mid-transaction rollback.
  - `tests/integration/seed.test.ts` — **2 passed**: Idempotent non-production seeding plus production safety rejecting weak admin passwords and skipping hardcoded demo fixtures.
  - `tests/integration/app.test.ts` — **4 passed**: DB-verified `GET /api/health` (`200` / `503`), `404` unmatched endpoint, query validation (`400`), public `GET /api/public/events`, `X-Request-Id`, `100kb` payload cap, and CORS origin allowlist.
  - `tests/integration/admin.routes.test.ts` — **2 passed**: `GET /api/admin/dashboard` authentication (`401`), admin RBAC (`403`), and real PostgreSQL summary/chart/table aggregations.

### Backend Code Coverage (`v8`)

| Area | % Statements | % Branch | % Functions | % Lines |
| :--- | :---: | :---: | :---: | :---: |
| **All Files** | **91.76%** | **79.73%** | **99.42%** | **91.76%** |
| `src/app.ts` | 98.60% | 87.50% | 100.00% | 98.60% |
| `src/config/env.ts` | 92.03% | 79.24% | 100.00% | 92.03% |
| `src/db/` | 93.04% | 86.15% | 100.00% | 93.04% |
| `src/domain/errors.ts` | 95.31% | 83.33% | 100.00% | 95.31% |
| `src/routes/` | 100.00% | 81.81% | 100.00% | 100.00% |
| `src/services/` | 92.47% | 84.57% | 100.00% | 92.47% |
| `src/repositories/` | 91.41% | 75.50% | 97.77% | 91.41% |
| `src/controllers/` | 86.89% | 69.04% | 100.00% | 86.89% |
| `src/middleware/` | 84.63% | 81.44% | 100.00% | 84.63% |
| `src/utils/cookies.ts` | 94.66% | 85.00% | 100.00% | 94.66% |

---

## 3. Frontend Test Suite Breakdown (`vitest run` + React Testing Library)

- `tests/ClientInterceptor.test.ts` — **4 passed**: Strictly in-memory access token lifecycle (never persisted in `localStorage`), `credentials: 'include'` + `X-Requested-With` headers, simultaneous `401` coalescing into one `/auth/refresh` + single-retry per request, infinite loop prevention when retry returns `401`, and network/login `401` safety.
- `tests/AuthContext.test.tsx` — **2 passed**: Silent cookie session restoration on mount with legacy `localStorage` scrubbing, unauthenticated startup handling, and offline-resilient client state clearing on `/auth/logout-all`.
- `tests/RoutingAndSession.test.tsx` — **4 passed**: Fresh `/` always renders public `LandingPage` even for signed-in users/admins, protected `/admin` refresh waits for `isInitializing` without flashing `/login`, unauthenticated access preserves destination across `/login?redirect=...`, attendee role access to `/admin` is blocked, and `"Sign Out All Devices"` clears state, lands on `/`, and blocks Back navigation from showing protected views.
- `tests/NavbarAndModals.test.tsx` — **3 passed**: `Navbar` & `AdminDashboardPage` notification/profile dropdown dismissal via `Escape`, outside click, menu selection, route changes, listener cleanup verification, and `Escape` dismissal across `BookingModal`, `AddSeatsModal`, and `EventFormModal`.
- `tests/EventCard.test.tsx` — **3 passed**: Event metadata rendering, `"Sold Out"` (`0` seats), and `"Already Started"` disabled state.
- `tests/AuthPages.test.tsx` — **3 passed**: Local WebP split-screen photography, password visibility toggle, demo autofill, `?event=` notice, embedded mode, password-confirmation check, and login/register submissions.
- `tests/DashboardSearch.test.tsx` — **1 passed**: Upcoming event loading, search filtering, modal booking, and live seat update.
- `tests/MyBookingsPage.test.tsx` — **1 passed**: Confirmed upcoming booking cancellation and UI update.
- `tests/AdminEventsPage.test.tsx` — **1 passed**: Admin table loading, seat replenishment, and delete confirmation.
- `tests/LandingPage.test.tsx` — **6 passed**: Sticky public nav, split hero login & demo buttons, real public event cards, category filter & empty state, error retry, Discover-Book-Attend walkthrough, FAQ accordion, and Contact Us validation.
- `tests/AttendeeExperience.test.tsx` — **4 passed**: Attendee `Navbar` profile dropdown, `DashboardPage` category chips/sorting/layout toggle, `MyBookingsPage` status tabs, and `ProfilePage` metrics & profile save.
- `tests/AdminDashboardPage.test.tsx` — **3 passed**: Collapsible sidebar, real KPI cards, charts, `Event Management`, `Booking Management`, `Attendees`, `Analytics`, `Sign Out`, and error retry.
