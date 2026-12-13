# EventPass — Event Ticket Booking System

**EventPass** is a full-stack event discovery and ticket booking web application built with **React 19, TypeScript, Tailwind CSS, Express, Node.js, PostgreSQL 17 (`pg`), and Vitest**, developed module-by-module using **Test-Driven Development (Red → Green → Refactor)**.

Anyone can browse upcoming public events on the landing page, create an attendee account to search/book tickets and manage cancellations, or sign in as an administrator to create events, manage seat inventory, and view real booking analytics.

---

## How the Application Works (User Guide)

### 1. Public Visitor (`/`, `/events`, `/login`, `/register`)
- Opening `/` always displays the public landing page with upcoming scheduled events pulled live from PostgreSQL, event categories (`Music`, `Sports`, `Technology`, `Workshops`), a `Discover → Book → Attend` overview, FAQs, a validated Contact Us form, and an embedded Sign In card (including one-click demo buttons for local testing).
- Clicking **Book** as a guest takes you to `/login?event=<id>` and sends you directly to that event's booking dialog after signing in.

### 2. Signed-In Attendee (`/dashboard`, `/bookings`, `/profile`)
- **Explore Events (`/dashboard`)**: Filter by category chips or search by name, venue, date range, and price range; sort by date, price, or available seats; toggle between grid and list views; and reserve `1–50` tickets in the **Book Tickets** modal. The **Book** button automatically disables when an event is sold out or has already started.
- **My Bookings (`/bookings`)**: View confirmed upcoming bookings, completed past events, and cancelled reservations across dedicated tabs. Upcoming bookings can be cancelled before the event start time, immediately returning seats to the event.
- **Profile & Security (`/profile`)**: Update display name, change password, view real personal ticket/spend statistics, or click **Sign Out All Devices** to revoke all active sessions.

### 3. Administrator Workspace (`/admin`)
- Protected by role-based access control on both frontend routes and backend APIs (`403` for non-admin users).
- Includes a collapsible sidebar (`Overview`, `Event Management`, `Booking Management`, `Attendees`, `Analytics`, `Profile and Settings`) showing real PostgreSQL KPI totals, booking trends and category charts, paginated tables, event creation/editing/cancellation/deletion controls, and seat replenishment.

---

## Key Engineering Highlights

- **Transaction & Concurrency Safety**: Ticket reservations (`POST /api/events/:id/book`), cancellations (`POST /api/bookings/:id/cancel`), seat updates, and event edits run inside PostgreSQL ACID transactions using `SELECT ... FOR UPDATE` row locks and optional `Idempotency-Key` advisory locks. Simultaneous requests for the last seat cannot oversell capacity, double-clicks replay safely, and double-cancellations cannot inflate seats above `total_seats`.
- **Server-Authoritative Pricing & Rules**: Ticket prices are locked from the database at booking time (`totalPrice = ticketPrice * tickets`). Client-supplied prices, roles, or user IDs are ignored, past/cancelled events cannot be booked or cancelled, and booked events cannot be physically deleted (`ON DELETE RESTRICT`).
- **Authentication & Session Lifecycle**: Short-lived `15m` access JWTs live strictly in frontend memory (never `localStorage`), paired with `7d` SHA-256 hashed refresh tokens in PostgreSQL (`refresh_sessions`) delivered via `HttpOnly; SameSite=Lax` cookies. Refreshing rotates tokens atomically, detects reuse to revoke the session family, isolates multi-device logins, validates `Origin`/`Referer` against CSRF, and clears client + history state on logout.

---

## Project Structure

```text
event-ticket-booking-system/
├── docker-compose.yml        # PostgreSQL 17 container with persistent volume & healthcheck
├── backend/                  # Express + TypeScript + PostgreSQL API
│   ├── src/
│   │   ├── config/           # Environment validation (DATABASE_URL, JWT_SECRET, cookies)
│   │   ├── controllers/      # HTTP request handlers & cookie serialization
│   │   ├── db/               # PostgreSQL pool manager, migrations, idempotent seeder
│   │   ├── domain/           # Typed HTTP errors and domain entities
│   │   ├── middleware/       # Auth/Admin RBAC, Zod validation, CSRF/no-store, rate limit, error handler
│   │   ├── repositories/     # PostgreSQL repositories & interface abstractions
│   │   ├── routes/           # Express REST routers
│   │   ├── services/         # Business logic (auth sessions, events, bookings, admin analytics)
│   │   ├── utils/            # Safe cookie parser/serializer
│   │   ├── app.ts            # Express app factory
│   │   └── server.ts         # Graceful HTTP server entrypoint
│   └── tests/                # Unit, PostgreSQL integration, and concurrency tests
├── frontend/                 # Vite + React 19 + TypeScript + Tailwind SPA
│   ├── src/
│   │   ├── api/              # Credentialed fetch client with in-memory token & single-flight 401 refresh
│   │   ├── components/       # Navbar, AuthSplitLayout, EventCard, SearchFilters, Modals, SiteFooter, admin/
│   │   ├── context/          # AuthProvider (startup cookie restore, logout, pageshow check)
│   │   ├── hooks/            # Reusable dropdown/modal dismissal hooks (useDismissible, useEscapeKey)
│   │   ├── pages/            # Landing, Login, Register, Dashboard, MyBookings, Profile, AdminDashboard
│   │   ├── types/            # Shared TypeScript models
│   │   └── utils/            # Safe internal redirect resolution & event category artwork helpers
│   └── tests/                # Vitest + React Testing Library test suites
├── docs/
│   ├── API.md                # Full REST API request/response reference
│   ├── ARCHITECTURE.md       # System design, schema, concurrency & security architecture
│   └── TEST_REPORT.md        # Complete test results and v8 coverage breakdown
├── prompts/
│   └── antigravity-session.jsonl  # Unedited raw tool-exported AI session log (paths redacted)
└── README.md
```

---

## Local Setup & Running Instructions

### Prerequisites
- **Node.js** v20+ (tested on Node v22 & v24)
- **npm** v10+
- **Docker** (or a local PostgreSQL 15+ instance)

### 1. Start PostgreSQL

Start the PostgreSQL 17 container (runs on host port `5433` to avoid colliding with a local Postgres on `5432`):

```bash
docker compose up -d --wait
```

*(To inspect the database directly in `psql`, run `docker exec -it event-booking-postgres psql -U postgres -d event_booking`.)*

### 2. Backend Setup

```bash
cd backend
npm install
cp .env.example .env
```

Default `backend/.env` values connect straight to the Docker PostgreSQL container:
- `PORT=4000`
- `DATABASE_URL=postgresql://postgres:postgres@localhost:5433/event_booking`
- `JWT_SECRET=...` (use a random 32+ character string in production)
- `JWT_EXPIRES_IN=15m` (`REFRESH_TOKEN_EXPIRES_DAYS=7`, `COOKIE_SECURE=false` for local HTTP dev)
- `CORS_ORIGIN=http://localhost:5173`

Seed sample events and demo accounts (migrations & seed also run automatically on boot unless `AUTO_SEED=false`), then start the backend server:

```bash
npm run seed
npm run dev
```

Backend API runs at `http://localhost:4000` (`GET http://localhost:4000/api/health`).

### 3. Frontend Setup

In a second terminal:

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:5173` in your browser. Vite proxies `/api/*` requests directly to `http://localhost:4000`.

### Default Seeded Demo Accounts (Non-Production)

| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@eventbooking.local` | `Admin@123456` |
| **Attendee** | `demo@eventbooking.local` | `Demo@123456` |

---

## Deploying to Production (Render Backend + Vercel Frontend)

The repository includes [render.yaml](render.yaml) (PostgreSQL + Backend Web Service) and [frontend/vercel.json](frontend/vercel.json) (SPA fallback routing):

1. **Backend & PostgreSQL on Render**:
   - Create a Blueprint from this repo (`render.yaml`) or manually create a PostgreSQL DB + Web Service (`Root Directory: backend`, `Build Command: npm ci --include=dev && npm run build`, `Start Command: npm start`, `Health Check Path: /api/health`).
   - Required production env vars: `NODE_ENV=production`, `DATABASE_URL` (Render Internal DB URL), `JWT_SECRET` (32+ chars), `ADMIN_PASSWORD` (12+ chars), `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=none`, `TRUST_PROXY=true`, and `CORS_ORIGIN=https://<your-app>.vercel.app`.
2. **Frontend on Vercel**:
   - Import the repo with `Root Directory: frontend`, Framework Preset `Vite`, Output Directory `dist`.
   - Set environment variable `VITE_API_URL=https://<your-render-service>.onrender.com/api` and deploy.
   - Update `CORS_ORIGIN` on Render with your live Vercel URL so cross-origin requests and `SameSite=None; Secure` refresh cookies succeed.

---

## Running Tests

### Backend (Unit, PostgreSQL Integration, Concurrency & Coverage)
Ensure PostgreSQL is running (`docker compose up -d --wait`), then:

```bash
cd backend
npm run test:coverage
npm run typecheck
npm run build
```

### Frontend (Unit, Interceptor, Routing & UI Tests)

```bash
cd frontend
npx vitest run --maxWorkers=2
npm run typecheck
npm run build
```

See [docs/TEST_REPORT.md](docs/TEST_REPORT.md) for the complete breakdown (**127 / 127 tests passing across 24 test files**, **91.76%** backend line coverage).

---

## REST API Overview

See [docs/API.md](docs/API.md) for request/response examples and error codes.

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Database connectivity health probe (`200 ok` / `503 error`) |
| `GET` | `/api/public/events` | Public | Upcoming scheduled events (supports sort & pagination) |
| `POST` | `/api/auth/register` | Public | Register attendee (`role: 'user'`), issue access JWT + HttpOnly refresh cookie |
| `POST` | `/api/auth/login` | Public | Sign in, create device session family, issue access JWT + cookie |
| `POST` | `/api/auth/refresh` | Cookie + CSRF | Rotate refresh token atomically, detect reuse, and issue fresh access JWT |
| `POST` | `/api/auth/logout` | Cookie / Bearer + CSRF | Revoke current device session family and clear refresh cookie |
| `POST` | `/api/auth/logout-all` | Protected + CSRF | Revoke all device sessions and bump `token_version` |
| `GET` | `/api/auth/me` | Protected | Fetch authenticated user profile |
| `PATCH` | `/api/auth/me` | Protected | Update profile name or change password |
| `GET` | `/api/admin/dashboard` | Admin | Fetch KPI summary, booking trends, category stats, bookings, and attendees |
| `GET` | `/api/events` | Protected | List upcoming scheduled events (supports sort & pagination) |
| `GET` | `/api/events/search` | Protected | Search by `name`, `venue`, `category`, date range, and price range |
| `GET` | `/api/events/:id` | Protected | Fetch a single event by ID |
| `POST` | `/api/events` | Admin | Create an upcoming event |
| `PUT` | `/api/events/:id` | Admin | Update event fields & capacity atomically (`totalSeats >= reservedSeats`) |
| `POST` | `/api/events/:id/cancel` | Admin | Cancel scheduled event and its active bookings atomically |
| `DELETE` | `/api/events/:id` | Admin | Delete an unbooked event (`409` if bookings exist) |
| `POST` | `/api/events/:id/add-seats` | Admin | Add capacity seats (`1–100000`) atomically |
| `POST` | `/api/events/:id/book` | Protected | Book `1–50` tickets atomically (optional `Idempotency-Key` header) |
| `GET` | `/api/bookings/me` | Protected | View paginated bookings for logged-in user |
| `POST` | `/api/bookings/:id/cancel` | Protected (Owner) | Cancel a confirmed upcoming booking and restore event seats |

---

## Screenshots

> Note: Automated headless Chrome screenshot capture was not run in this environment (`DevToolsActivePort` unavailable). You can inspect every screen live at `http://localhost:5173` after starting the PostgreSQL, backend, and frontend processes above.

---

## My AI Usage

### AI Tools Used
- **Antigravity (Gemini)**: Used inside the IDE workspace as an AI pair programmer for planning, TDD test authoring, refactoring, and verification across the entire build.

### How I Used AI & Development Progression
1. **Modular TDD Core (`2026-12-12`)**: Built the backend module-by-module (`errors/config/db`, `auth`, `events`, `bookings`, `seed`) and initial React/Tailwind frontend following a Red → Green → Refactor commit sequence with AI co-authorship.
2. **PostgreSQL 17 Migration**: Decided to move persistence from SQLite to PostgreSQL 17 for production-grade constraints and concurrency; used AI to configure Docker Compose, implement `pg.Pool` schema-isolated test databases, and rewrite repositories behind the existing TypeScript interfaces without breaking higher layers.
3. **UI & Experience Redesign**: Collaborated with AI to turn the initial views into a commercial product experience: a dark-navy/indigo landing page with real public events, separate attendee (`/dashboard`, `/bookings`, `/profile`) and admin SaaS (`/admin`) interfaces driven by real PostgreSQL analytics, and split-screen login/register screens backed by local WebP photography.
4. **Backend Hardening & Auth/Session Lifecycle (`2026-12-13`)**: Audited and hardened database constraints, `SELECT ... FOR UPDATE` transactions, `Idempotency-Key` locks, rate limiting, and structured logging; then migrated the frontend/backend auth flow to `15m` in-memory access tokens + `HttpOnly` refresh cookies with rotation, reuse detection, safe role redirects, and clean dropdown/modal dismissal hooks.

### Reflection on AI Impact
Working in strict TDD increments meant AI speed never came at the cost of hidden regressions: failing tests came first on every module, and every change—from swapping SQLite to PostgreSQL to adding concurrent token-refresh coalescing—was verified directly against real test runs before committing.

> **About `prompts/`**: Per assessment instructions requiring the raw, unedited tool export (not summarized or manually edited history), [prompts/antigravity-session.jsonl](file:///run/media/aadarsh/New%20Volume/Event_Ticket_Booking_system/prompts/antigravity-session.jsonl) contains the native `.jsonl` export generated by Antigravity with only local workspace/home directory paths redacted (`<WORKSPACE>`, `<HOME>`).
