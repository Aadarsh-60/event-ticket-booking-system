import type { DatabaseManager } from './database';

/**
 * Applies idempotent PostgreSQL schema migrations and invariants for
 * users, events, bookings, and booking idempotency keys.
 */
export async function runMigrations(dbManager: DatabaseManager): Promise<void> {
  await dbManager.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('user', 'admin')) DEFAULT 'user',
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      token_version INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
      ON users (LOWER(email));

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      event_code TEXT NOT NULL,
      name TEXT NOT NULL,
      venue TEXT NOT NULL,
      category TEXT NOT NULL,
      date_time TIMESTAMPTZ NOT NULL,
      ticket_price DOUBLE PRECISION NOT NULL CHECK (ticket_price >= 0),
      total_seats INTEGER NOT NULL CHECK (total_seats >= 1),
      seats_available INTEGER NOT NULL CHECK (seats_available >= 0 AND seats_available <= total_seats),
      status TEXT NOT NULL CHECK (status IN ('scheduled', 'cancelled')) DEFAULT 'scheduled',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    ALTER TABLE events ADD COLUMN IF NOT EXISTS total_seats INTEGER;
    ALTER TABLE events ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'scheduled';

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      event_id TEXT NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
      tickets INTEGER NOT NULL CHECK (tickets >= 1),
      total_price DOUBLE PRECISION NOT NULL CHECK (total_price >= 0),
      status TEXT NOT NULL CHECK (status IN ('confirmed', 'cancelled')) DEFAULT 'confirmed',
      booked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      cancelled_at TIMESTAMPTZ
    );

    UPDATE events e
    SET total_seats = GREATEST(
      e.seats_available + COALESCE(
        (SELECT SUM(b.tickets) FROM bookings b WHERE b.event_id = e.id AND b.status = 'confirmed'),
        0
      ),
      1
    )
    WHERE e.total_seats IS NULL;

    ALTER TABLE events ALTER COLUMN total_seats SET NOT NULL;

    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'events'::regclass AND conname = 'chk_events_total_seats_positive'
      ) THEN
        ALTER TABLE events
          ADD CONSTRAINT chk_events_total_seats_positive CHECK (total_seats >= 1);
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'events'::regclass AND conname = 'chk_events_seats_within_capacity'
      ) THEN
        ALTER TABLE events
          ADD CONSTRAINT chk_events_seats_within_capacity CHECK (seats_available <= total_seats);
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'events'::regclass AND conname = 'chk_events_status_valid'
      ) THEN
        ALTER TABLE events
          ADD CONSTRAINT chk_events_status_valid CHECK (status IN ('scheduled', 'cancelled'));
      END IF;

      -- Ensure bookings.event_id uses ON DELETE RESTRICT even on migrated databases.
      IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'bookings'::regclass
          AND contype = 'f'
          AND confrelid = 'events'::regclass
          AND confdeltype <> 'r'
      ) THEN
        ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_event_id_fkey;
        ALTER TABLE bookings
          ADD CONSTRAINT bookings_event_id_fkey
          FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT;
      END IF;
    END $$;

    CREATE UNIQUE INDEX IF NOT EXISTS idx_events_code_lower
      ON events (LOWER(event_code));
    CREATE INDEX IF NOT EXISTS idx_events_date_time ON events(date_time);
    CREATE INDEX IF NOT EXISTS idx_events_status_date_time ON events(status, date_time);
    CREATE INDEX IF NOT EXISTS idx_events_category ON events(LOWER(category));
    CREATE INDEX IF NOT EXISTS idx_events_price ON events(ticket_price);

    CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON bookings(user_id);
    CREATE INDEX IF NOT EXISTS idx_bookings_user_booked_at ON bookings(user_id, booked_at DESC);
    CREATE INDEX IF NOT EXISTS idx_bookings_event_id ON bookings(event_id);
    CREATE INDEX IF NOT EXISTS idx_bookings_event_status ON bookings(event_id, status);

    CREATE TABLE IF NOT EXISTS booking_idempotency_keys (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      idempotency_key TEXT NOT NULL,
      event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      tickets INTEGER NOT NULL CHECK (tickets >= 1),
      booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, idempotency_key)
    );

    CREATE TABLE IF NOT EXISTS refresh_sessions (
      id TEXT PRIMARY KEY,
      family_id TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMPTZ NOT NULL,
      revoked_at TIMESTAMPTZ,
      replaced_by_id TEXT,
      user_agent TEXT,
      ip_address TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_refresh_sessions_user_id ON refresh_sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_refresh_sessions_family_id ON refresh_sessions(family_id);
    CREATE INDEX IF NOT EXISTS idx_refresh_sessions_expires_at ON refresh_sessions(expires_at);
  `);
}
