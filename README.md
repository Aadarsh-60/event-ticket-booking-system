# EventPass — Event Ticket Booking System

A full-stack **Event Ticket Booking System** built with **Node.js, TypeScript, Express, PostgreSQL 17 (`pg`), React 19, Tailwind CSS, and Vitest**, developed module-by-module using strict **Test-Driven Development (Red → Green → Refactor)**.

---

## Features

### Backend REST API
- **Authentication, Refresh Sessions & RBAC (`JWT` + HttpOnly Cookies + `bcryptjs`)**: User registration (`POST /api/auth/register`) with `8–72` byte complexity validation, login (`POST /api/auth/login`), short-lived `15m` access tokens paired with DB-persisted SHA-256 hashed refresh token families in `refresh_sessions` (`POST /api/auth/refresh` atomic rotation + concurrent coalescing + reuse family revocation), per-device logout (`POST /api/auth/logout`) and cross-device revocation (`POST /api/auth/logout-all`), CSRF `Origin`/`Referer` validation, `Cache-Control: no-store` response headers, live DB checks on every request, RBAC (`user`/`admin`), and rate limiting (`429`).
- **Admin Dashboard Analytics (`GET /api/admin/dashboard`)**: Admin-only real PostgreSQL aggregations across events, confirmed/cancelled bookings, booked seats, booking value, daily booking trends, category distribution, and attendee activity.
- **Event Management**:
  - Admin-only creation (`POST /api/events` rejecting past dates & zero capacity), atomic `FOR UPDATE` updates (`PUT /api/events/:id` protecting `totalSeats >= reservedSeats`), atomic cancellation (`POST /api/events/:id/cancel`), booking-safe deletion (`DELETE /api/events/:id` enforcing `ON DELETE RESTRICT`), and seat replenishment (`POST /api/events/:id/add-seats`).
  - Unique case-insensitive `eventCode` enforcement (`LOWER(event_code)` unique index).
  - Chronological upcoming events feed (`GET /api/events`) and multi-criteria search (`GET /api/events/search`) with server-side sorting, pagination, PostgreSQL `ILIKE` wildcard escaping, and admin-only filtering for past/cancelled records.
- **Bookings & Concurrency Safety**:
  - Atomic ticket booking (`POST /api/events/:id/book` with optional `Idempotency-Key` advisory locking) and owner-only cancellation (`POST /api/bookings/:id/cancel`) wrapped in PostgreSQL ACID transactions with `SELECT ... FOR UPDATE` and capacity bounds (`seats_available <= total_seats`) to prevent overselling, duplicate retries, and double-cancellation under concurrent requests.
  - Backend-only price snapshot calculation (`totalPrice = ticketPrice * tickets` at booking time) stored on every booking record.
  - Strict validation: bounded ticket counts (`1–50`), no cancelled/past-event bookings or cancellations, and paginated user booking history (`GET /api/bookings/me`).

### Frontend SPA (React + TypeScript + Tailwind CSS)
- **Public Landing Experience**: Dark navy & indigo split-screen hero with embedded login form and quick demo account buttons, sticky navigation, platform highlights, live upcoming events fetched from PostgreSQL with category imagery, interactive categories (`Music`, `Sports`, `Technology`, `Workshops`), Discover–Book–Attend walkthrough, About Us, FAQ accordion, validated Contact Us form, CTA banner, and footer. Unauthenticated visitors can browse public events and are routed to sign in before booking.
- **Authentication & Auth Pages (`LoginPage`, `RegisterPage`, `AuthSplitLayout`)**: Responsive split-screen layout backed by locally optimized WebP event photographs (`/images/auth-login-bg.webp`, `/images/auth-register-bg.webp`), neutral contrast overlay, clean white cards with indigo accents, password visibility toggles, confirm-password validation, inline error alerts, quick-fill demo buttons, and `?event=` redirect preservation.
- **Attendee Experience (`DashboardPage`, `MyBookingsPage`, `ProfilePage`)**: Sticky navbar (`Explore Events`, `My Bookings`, notifications, profile dropdown), hero banner with photography & search, category tabs (`Concerts`, `Conferences`, `Sports`, `Theatre`, plus dynamic categories), sorting, grid/list view toggle, **Book Tickets** modal with live total calculation, status-tabbed **My Bookings** (`Upcoming`, `Completed`, `Cancelled`) with owner cancellation on upcoming bookings, and `/profile` account settings with real spend/booking summaries.
- **Admin SaaS Dashboard (`AdminDashboardPage`, `AdminCharts`, `AdminEventsSection`)**: Role-gated workspace with a collapsible sidebar (`Overview`, `Event Management`, `Booking Management`, `Attendees`, `Analytics`, `Profile and Settings`, `Sign Out`), real KPI cards, Booking Trends & Category Distribution charts, paginated/filterable event & booking tables, and full event CRUD + seat replenishment modals.

---

## Project Structure

```text
event-ticket-booking-system/
├── docker-compose.yml        # PostgreSQL 17 container with persistent volume & healthcheck
├── backend/                  # Express + TypeScript + PostgreSQL API
│   ├── src/
│   │   ├── config/           # Environment config validation (DATABASE_URL, JWT_SECRET)
│   │   ├── controllers/      # Async HTTP request/response handlers
│   │   ├── db/               # PostgreSQL DatabaseManager (pg.Pool), migrations, seeder
│   │   ├── domain/           # Typed errors and domain entities
│   │   ├── middleware/       # Auth (JWT/Admin), Zod validation, error handler
│   │   ├── repositories/     # PostgreSQL repositories & DIP interfaces
│   │   ├── routes/           # Express routers
│   │   ├── services/         # Async business logic layer
│   │   ├── scripts/          # CLI seed script
│   │   ├── app.ts            # Express app factory
│   │   └── server.ts         # HTTP server entrypoint
│   └── tests/                # Unit, PostgreSQL integration, and concurrency tests
├── frontend/                 # Vite + React + TypeScript + Tailwind SPA
│   ├── src/
│   │   ├── api/              # Typed fetch API client
│   │   ├── components/       # Navbar, AuthSplitLayout, EventCard, SearchFilters, Modals, SiteFooter, admin/
│   │   ├── context/          # AuthContext
│   │   ├── pages/            # Landing, Login, Register, Dashboard, MyBookings, Profile, AdminDashboard, AdminEvents
│   │   └── types/            # Frontend TypeScript interfaces
│   └── tests/                # Vitest + React Testing Library specs
├── docs/
│   ├── API.md                # Full REST API request/response documentation
│   ├── ARCHITECTURE.md       # System design & concurrency documentation
│   ├── TEST_REPORT.md        # Detailed test suite & coverage report
│   └── screenshots/          # Application screenshots directory
├── prompts/                  # Raw AI session chat transcripts
└── README.md
```

---

## Local Setup & Running Instructions

### Prerequisites
- **Node.js** v20+ (tested on Node v22 & v24)
- **npm** v10+
- **Docker** (or a local PostgreSQL 15+ instance)

### 1. Start PostgreSQL

Start the included PostgreSQL 17 container (exposed on port `5433` by default to avoid conflicting with any local Postgres on `5432`):

```bash
docker compose up -d --wait
```

### 2. Backend Setup

```bash
cd backend
npm install
cp .env.example .env
```

Review `backend/.env` (defaults connect directly to the Docker PostgreSQL container):
- `PORT=4000`
- `DATABASE_URL=postgresql://postgres:postgres@localhost:5433/event_booking`
- `JWT_SECRET=...` (replace with a 32+ character secret for production)
- `JWT_EXPIRES_IN=15m` (`REFRESH_TOKEN_EXPIRES_DAYS=7`, `COOKIE_SECURE=false` for local HTTP dev)
- `CORS_ORIGIN=http://localhost:5173`

Run the idempotent database seed (migrations & seed also run automatically on server boot when `AUTO_SEED` is not `'false'`):
```bash
npm run seed
```

Start the backend API in development mode:
```bash
npm run dev
```
The API will be available at `http://localhost:4000` (health check: `GET http://localhost:4000/api/health`).

### 3. Frontend Setup

In a separate terminal:
```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```
Open `http://localhost:5173` in your browser. The Vite dev server proxies `/api/*` requests directly to `http://localhost:4000`.

### Default Seeded Demo Accounts
| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@eventbooking.local` | `Admin@123456` |
| **Attendee** | `demo@eventbooking.local` | `Demo@123456` |

---

## Running Tests

### Backend (Unit, PostgreSQL Integration, Concurrency & Coverage)
Ensure PostgreSQL is running (`docker compose up -d --wait`), then:
```bash
cd backend
npm run test:coverage
npm run typecheck
```
*(Optional: set `TEST_DATABASE_URL` if using a custom PostgreSQL connection string.)*

### Frontend (Component & Page Tests)
```bash
cd frontend
npm test
npm run typecheck
npm run build
```

See [docs/TEST_REPORT.md](docs/TEST_REPORT.md) for the complete test breakdown (124/124 tests passing across 24 test files, 90.99% backend line coverage).

---

## REST API Reference

See [docs/API.md](docs/API.md) for complete request/response JSON examples and error codes.

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Database connectivity health probe (`200 ok` / `503 error`) |
| `GET` | `/api/public/events` | Public | Read-only upcoming scheduled events (supports sort/pagination) |
| `POST` | `/api/auth/register` | Public | Register a new standard user (`role: 'user'`), issue JWT + HttpOnly refresh cookie |
| `POST` | `/api/auth/login` | Public | Authenticate user, start device session family, issue JWT + HttpOnly cookie |
| `POST` | `/api/auth/refresh` | Cookie + CSRF | Rotate refresh cookie atomically, detect reuse, and issue fresh access token |
| `POST` | `/api/auth/logout` | Cookie / Bearer + CSRF | Revoke current device session family and clear refresh cookie |
| `POST` | `/api/auth/logout-all` | Protected + CSRF | Revoke all device sessions and bump `token_version` for current user |
| `GET` | `/api/auth/me` | Protected | Fetch the authenticated user's profile |
| `PATCH` | `/api/auth/me` | Protected | Update profile name or change password |
| `GET` | `/api/admin/dashboard` | Admin | Fetch real KPI summary, trends, category breakdown, bookings, and attendees |
| `GET` | `/api/events` | Protected | List upcoming scheduled events (supports `sortBy`, `sortOrder`, `page`, `limit`) |
| `GET` | `/api/events/search` | Protected | Filter by `name`, `venue`, `category`, dates, prices, sort, pagination |
| `GET` | `/api/events/:id` | Protected | Get single event details |
| `POST` | `/api/events` | Admin | Create an upcoming event (rejects past dates and `< 1` seats) |
| `PUT` | `/api/events/:id` | Admin | Atomic event update (`totalSeats >= reservedSeats`) |
| `POST` | `/api/events/:id/cancel` | Admin | Cancel scheduled event & active confirmed bookings atomically |
| `DELETE` | `/api/events/:id` | Admin | Delete an unbooked event (`409` if bookings exist) |
| `POST` | `/api/events/:id/add-seats` | Admin | Add seats (`1–100000`) atomically to active event |
| `POST` | `/api/events/:id/book` | Protected | Book `1–50` tickets atomically (optional `Idempotency-Key` header) |
| `GET` | `/api/bookings/me` | Protected | Paginated bookings for authenticated user |
| `POST` | `/api/bookings/:id/cancel` | Protected (Owner) | Cancel a confirmed upcoming booking and restore seats within capacity |

---

## Screenshots

> Note: Automated headless Chrome screenshot capture was unavailable in this environment because Chrome DevTools remote debugging was not active (`DevToolsActivePort` not present). You can inspect the running UI at `http://localhost:5173` after starting both servers above and save screenshots to `docs/screenshots/`.

---

## My AI Usage

### AI Tools Used
- **Antigravity (Gemini)**: Used as an engineering pair programmer and architect inside the IDE workspace throughout the assessment.

### How AI Was Used
1. **Architecture & Requirement Breakdown**: Used Antigravity to decompose the specification into clean SOLID layers (`repositories/interfaces.ts`, domain error hierarchy, Zod validation schemas) so swapping persistence from SQLite to PostgreSQL required zero changes to controllers, routes, or frontend.
2. **Strict TDD Workflow (Red → Green → Refactor)**: Used Antigravity to author failing unit, integration, and race-condition tests *first* for each module (committed separately as Red commits), verify expected failures with Vitest, implement passing code (Green), and refactor shared row mappers cleanly.
3. **PostgreSQL Migration & Concurrency Safety**: Used Antigravity to provision PostgreSQL 17 via Docker Compose, implement `pg.Pool` schema-isolated test provisioning (`test_<uuid>`), enforce `SELECT ... FOR UPDATE` row-level locking inside ACID transactions, and validate zero overselling/double-cancellation under parallel `Promise.all` requests.
4. **Frontend UI & Component Testing**: Used Antigravity to scaffold the React 19 + Tailwind CSS SPA and write React Testing Library specs covering disabled button states (sold-out / started events), search filtering, owner cancellation rules, and admin event management.

### Reflection on AI Impact
Using AI in a strict module-by-module TDD loop kept implementation focused and verifiable: writing tests before code prevented scope drift and made the later migration from SQLite to PostgreSQL fast and safe because the decoupled repository interfaces and full integration suite immediately validated every behavioral invariant against real PostgreSQL 17. Every generated file, test output, and edge case was executed and verified locally before committing.

Raw, unedited session transcripts are archived in [`prompts/`](prompts/).
