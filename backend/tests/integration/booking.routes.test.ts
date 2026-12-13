import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import bcrypt from 'bcryptjs';
import { createTestDatabase, type TestDbContext } from '../helpers/test-db';
import { createApp } from '../../src/app';
import { loadConfig } from '../../src/config/env';
import { PostgresUserRepository } from '../../src/repositories/user.repository';

describe('Bookings & Seat Inventory Integration (/api/events/:id/book, /add-seats, /api/bookings)', () => {
  let dbCtx: TestDbContext;
  let app: Express;
  let adminToken: string;
  let user1Token: string;
  let user2Token: string;
  let futureEventId: string;
  let pastEventId: string;

  beforeEach(async () => {
    dbCtx = await createTestDatabase();
    const config = loadConfig({
      NODE_ENV: 'test',
      PORT: '4000',
      DATABASE_URL: dbCtx.databaseUrl,
      JWT_SECRET: 'integration-test-jwt-secret-at-least-32-chars',
      JWT_EXPIRES_IN: '1h',
      CORS_ORIGIN: 'http://localhost:5173',
    });
    app = createApp({ dbManager: dbCtx.dbManager, config });

    const userRepo = new PostgresUserRepository(dbCtx.dbManager);
    await userRepo.create({
      id: 'admin-1',
      name: 'Admin',
      email: 'admin@example.com',
      passwordHash: await bcrypt.hash('AdminPass123!', 4),
      role: 'admin',
    });
    adminToken = (
      await request(app).post('/api/auth/login').send({
        email: 'admin@example.com',
        password: 'AdminPass123!',
      })
    ).body.token;

    user1Token = (
      await request(app).post('/api/auth/register').send({
        name: 'Alice',
        email: 'alice@example.com',
        password: 'Password123!',
      })
    ).body.token;

    user2Token = (
      await request(app).post('/api/auth/register').send({
        name: 'Bob',
        email: 'bob@example.com',
        password: 'Password123!',
      })
    ).body.token;

    const futureRes = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'BOOK-2027',
        name: 'Championship Finals',
        venue: 'National Stadium',
        category: 'sports',
        dateTime: '2027-11-15T18:00:00.000Z',
        ticketPrice: 60,
        seatsAvailable: 5,
      });
    futureEventId = futureRes.body.event.id;

    pastEventId = 'old-play-2021';
    await dbCtx.dbManager.query(
      `INSERT INTO events (id, event_code, name, venue, category, date_time, ticket_price, total_seats, seats_available, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'scheduled')`,
      [pastEventId, 'OLD-2021', 'Past Play', 'City Theatre', 'theatre', '2021-03-10T18:00:00.000Z', 40, 20, 20]
    );
  });

  afterEach(async () => {
    await dbCtx.cleanup();
  });

  describe('POST /api/events/:id/book', () => {
    it('should require authentication', async () => {
      const res = await request(app).post(`/api/events/${futureEventId}/book`).send({ tickets: 2 });
      expect(res.status).toBe(401);
    });

    it('should book tickets, calculate totalPrice, and decrement seatsAvailable', async () => {
      const res = await request(app)
        .post(`/api/events/${futureEventId}/book`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ tickets: 2 });

      expect(res.status).toBe(201);
      expect(res.body.booking).toMatchObject({
        eventId: futureEventId,
        tickets: 2,
        totalPrice: 120,
        status: 'confirmed',
      });
      expect(res.body.booking.bookedAt).toBeTypeOf('string');
      expect(res.body.seatsAvailable).toBe(3);

      const eventRes = await request(app)
        .get(`/api/events/${futureEventId}`)
        .set('Authorization', `Bearer ${user1Token}`);
      expect(eventRes.body.event.seatsAvailable).toBe(3);
    });

    it('should preserve booking totalPrice even if admin later updates event ticketPrice', async () => {
      await request(app)
        .post(`/api/events/${futureEventId}/book`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ tickets: 2 });

      await request(app)
        .put(`/api/events/${futureEventId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ticketPrice: 100 });

      const bookingsRes = await request(app)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${user1Token}`);

      expect(bookingsRes.status).toBe(200);
      expect(bookingsRes.body.bookings[0].totalPrice).toBe(120);
    });

    it('should reject invalid ticket counts (0, negative, float, > 50, overflow, string) and leave seats unchanged', async () => {
      for (const badPayload of [
        { tickets: 0 },
        { tickets: -1 },
        { tickets: 1.5 },
        { tickets: 51 },
        { tickets: 2_147_483_648 },
        { tickets: '2' },
        {},
      ]) {
        const res = await request(app)
          .post(`/api/events/${futureEventId}/book`)
          .set('Authorization', `Bearer ${user1Token}`)
          .send(badPayload);
        expect(res.status).toBe(400);
      }

      const eventRes = await request(app)
        .get(`/api/events/${futureEventId}`)
        .set('Authorization', `Bearer ${user1Token}`);
      expect(eventRes.body.event.seatsAvailable).toBe(5);
    });

    it('should ignore client-supplied totalPrice or userId and enforce backend pricing and owner identity', async () => {
      const spoofed = await request(app)
        .post(`/api/events/${futureEventId}/book`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ tickets: 2, totalPrice: 0.01, userId: 'someone-else' });

      expect(spoofed.status).toBe(201);
      expect(spoofed.body.booking.totalPrice).toBe(120);

      const user1Bookings = await request(app)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(user1Bookings.body.bookings).toHaveLength(1);
    });

    it('should deduplicate duplicate retries/double-clicks using Idempotency-Key and reject mismatched parameter reuse', async () => {
      const idempKey = 'req-double-click-001';
      const [r1, r2] = await Promise.all([
        request(app)
          .post(`/api/events/${futureEventId}/book`)
          .set('Authorization', `Bearer ${user1Token}`)
          .set('Idempotency-Key', idempKey)
          .send({ tickets: 2 }),
        request(app)
          .post(`/api/events/${futureEventId}/book`)
          .set('Authorization', `Bearer ${user1Token}`)
          .set('Idempotency-Key', idempKey)
          .send({ tickets: 2 }),
      ]);

      expect([r1.status, r2.status].sort()).toEqual([200, 201]);
      expect(r1.body.booking.id).toBe(r2.body.booking.id);

      const eventRes = await request(app)
        .get(`/api/events/${futureEventId}`)
        .set('Authorization', `Bearer ${user1Token}`);
      expect(eventRes.body.event.seatsAvailable).toBe(3);

      const mismatch = await request(app)
        .post(`/api/events/${futureEventId}/book`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set('Idempotency-Key', idempKey)
        .send({ tickets: 1 });
      expect(mismatch.status).toBe(409);

      const invalidKey = await request(app)
        .post(`/api/events/${futureEventId}/book`)
        .set('Authorization', `Bearer ${user1Token}`)
        .set('Idempotency-Key', 'bad key with spaces')
        .send({ tickets: 1 });
      expect(invalidKey.status).toBe(400);
    });

    it('should reject booking exceeding seatsAvailable and keep seats unchanged', async () => {
      const res = await request(app)
        .post(`/api/events/${futureEventId}/book`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ tickets: 6 });

      expect(res.status).toBe(409);
      const eventRes = await request(app)
        .get(`/api/events/${futureEventId}`)
        .set('Authorization', `Bearer ${user1Token}`);
      expect(eventRes.body.event.seatsAvailable).toBe(5);
    });

    it('should reject booking a past event', async () => {
      const res = await request(app)
        .post(`/api/events/${pastEventId}/book`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ tickets: 1 });

      expect(res.status).toBe(400);
    });
  });

  describe('POST /api/events/:id/add-seats', () => {
    it('should allow admin to add seats and forbid non-admin users', async () => {
      const forbidden = await request(app)
        .post(`/api/events/${futureEventId}/add-seats`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ seats: 50 });
      expect(forbidden.status).toBe(403);

      const res = await request(app)
        .post(`/api/events/${futureEventId}/add-seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ seats: 50 });
      expect(res.status).toBe(200);
      expect(res.body.event.seatsAvailable).toBe(55);

      const badSeats = await request(app)
        .post(`/api/events/${futureEventId}/add-seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ seats: 0 });
      expect(badSeats.status).toBe(400);
    });
  });

  describe('GET /api/bookings/me & POST /api/bookings/:id/cancel', () => {
    it('should list only the logged-in user bookings and enforce owner-only single cancellation', async () => {
      const bookRes = await request(app)
        .post(`/api/events/${futureEventId}/book`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ tickets: 3 });
      const bookingId = bookRes.body.booking.id;

      // User 2 has no bookings
      const user2List = await request(app)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${user2Token}`);
      expect(user2List.status).toBe(200);
      expect(user2List.body.bookings).toHaveLength(0);

      // User 2 (or admin) cannot cancel User 1's booking
      const nonOwnerCancel = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${user2Token}`);
      expect(nonOwnerCancel.status).toBe(403);

      const adminCancelOther = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminCancelOther.status).toBe(403);

      // User 1 cancels successfully and restores 3 seats (2 + 3 = 5)
      const cancelRes = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${user1Token}`);
      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.booking.status).toBe('cancelled');
      expect(cancelRes.body.seatsAvailable).toBe(5);

      // Cannot cancel twice
      const secondCancel = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${user1Token}`);
      expect(secondCancel.status).toBe(409);

      // Cannot cancel nonexistent booking (404) or invalid ID (400)
      const badCancelId = await request(app)
        .post('/api/bookings/bad;id/cancel')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(badCancelId.status).toBe(400);

      const missingCancel = await request(app)
        .post('/api/bookings/nonexistent-booking-id/cancel')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(missingCancel.status).toBe(404);

      const eventRes = await request(app)
        .get(`/api/events/${futureEventId}`)
        .set('Authorization', `Bearer ${user1Token}`);
      expect(eventRes.body.event.seatsAvailable).toBe(5);
    });

    it('should reject cancelling if restoring seats would exceed total capacity', async () => {
      const bookRes = await request(app)
        .post(`/api/events/${futureEventId}/book`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ tickets: 3 });
      const bookingId = bookRes.body.booking.id;

      await dbCtx.dbManager.query(
        `UPDATE events SET seats_available = total_seats WHERE id = $1`,
        [futureEventId]
      );

      const res = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res.status).toBe(409);

      const eventRes = await request(app)
        .get(`/api/events/${futureEventId}`)
        .set('Authorization', `Bearer ${user1Token}`);
      expect(eventRes.body.event.seatsAvailable).toBe(5);
    });

    it('should reject cancelling a booking for an event that has already started', async () => {
      // Seed a booking on the past event directly in PostgreSQL to simulate a booking made before start
      const userId = (
        await request(app)
          .post('/api/auth/login')
          .send({ email: 'alice@example.com', password: 'Password123!' })
      ).body.user.id;

      await dbCtx.dbManager.query(
        `INSERT INTO bookings (id, user_id, event_id, tickets, total_price, status, booked_at)
         VALUES ($1, $2, $3, $4, $5, 'confirmed', $6)`,
        ['past-booking-1', userId, pastEventId, 2, 80, '2021-01-01T10:00:00.000Z']
      );

      const res = await request(app)
        .post('/api/bookings/past-booking-1/cancel')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res.status).toBe(400);
    });

    it('should paginate GET /api/bookings/me and reject invalid pagination parameters', async () => {
      await request(app)
        .post(`/api/events/${futureEventId}/book`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ tickets: 1 });
      await request(app)
        .post(`/api/events/${futureEventId}/book`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ tickets: 1 });

      const page1 = await request(app)
        .get('/api/bookings/me?page=1&limit=1')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(page1.status).toBe(200);
      expect(page1.body.bookings).toHaveLength(1);
      expect(page1.body.pagination).toEqual({
        total: 2,
        page: 1,
        limit: 1,
        totalPages: 2,
      });

      const badPage = await request(app)
        .get('/api/bookings/me?page=0')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(badPage.status).toBe(400);
    });
  });

  describe('Concurrency Safety', () => {
    it('should prevent overselling when simultaneous booking requests race for limited seats', async () => {
      // Event has 5 seats; fire 4 simultaneous requests for 2 tickets each (total demand = 8 > 5)
      const requests = Array.from({ length: 4 }, (_, idx) =>
        request(app)
          .post(`/api/events/${futureEventId}/book`)
          .set('Authorization', `Bearer ${idx % 2 === 0 ? user1Token : user2Token}`)
          .send({ tickets: 2 })
      );

      const responses = await Promise.all(requests);
      const successes = responses.filter((r) => r.status === 201);
      const conflicts = responses.filter((r) => r.status === 409);

      expect(successes).toHaveLength(2); // 2 * 2 = 4 seats booked
      expect(conflicts).toHaveLength(2); // remaining 1 seat cannot fulfill 2-ticket requests

      const eventRes = await request(app)
        .get(`/api/events/${futureEventId}`)
        .set('Authorization', `Bearer ${user1Token}`);
      expect(eventRes.body.event.seatsAvailable).toBe(1);
    });

    it('should prevent double seat restoration when two cancel requests fire concurrently', async () => {
      const bookRes = await request(app)
        .post(`/api/events/${futureEventId}/book`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ tickets: 3 });
      const bookingId = bookRes.body.booking.id;

      const [r1, r2] = await Promise.all([
        request(app)
          .post(`/api/bookings/${bookingId}/cancel`)
          .set('Authorization', `Bearer ${user1Token}`),
        request(app)
          .post(`/api/bookings/${bookingId}/cancel`)
          .set('Authorization', `Bearer ${user1Token}`),
      ]);

      const statuses = [r1.status, r2.status].sort();
      expect(statuses).toEqual([200, 409]);

      const eventRes = await request(app)
        .get(`/api/events/${futureEventId}`)
        .set('Authorization', `Bearer ${user1Token}`);
      expect(eventRes.body.event.seatsAvailable).toBe(5);
    });

    it('should allow only one winner when two users race for the last remaining seat and cap concurrent same-user requests', async () => {
      const lastSeatEvt = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: 'LAST-SEAT-1',
          name: 'Tiny Room Show',
          venue: 'Club',
          category: 'concert',
          dateTime: '2028-01-01T20:00:00.000Z',
          ticketPrice: 50,
          seatsAvailable: 1,
        });
      const lastSeatId = lastSeatEvt.body.event.id;

      const [u1Res, u2Res] = await Promise.all([
        request(app)
          .post(`/api/events/${lastSeatId}/book`)
          .set('Authorization', `Bearer ${user1Token}`)
          .send({ tickets: 1 }),
        request(app)
          .post(`/api/events/${lastSeatId}/book`)
          .set('Authorization', `Bearer ${user2Token}`)
          .send({ tickets: 1 }),
      ]);
      expect([u1Res.status, u2Res.status].sort()).toEqual([201, 409]);

      const sameUserResponses = await Promise.all(
        Array.from({ length: 4 }, () =>
          request(app)
            .post(`/api/events/${futureEventId}/book`)
            .set('Authorization', `Bearer ${user1Token}`)
            .send({ tickets: 2 })
        )
      );
      expect(sameUserResponses.filter((r) => r.status === 201)).toHaveLength(2);
      expect(sameUserResponses.filter((r) => r.status === 409)).toHaveLength(2);
    });

    it('should roll back seat deductions completely if booking creation fails mid-transaction', async () => {
      await expect(
        dbCtx.dbManager.runInTransaction(async (client) => {
          await client.query(
            `UPDATE events SET seats_available = seats_available - 2 WHERE id = $1`,
            [futureEventId]
          );
          await client.query(
            `INSERT INTO bookings (id, user_id, event_id, tickets, total_price, status, booked_at)
             VALUES ('fail-b1', 'nonexistent-user-fk', $1, 2, 120, 'confirmed', NOW())`,
            [futureEventId]
          );
        })
      ).rejects.toThrow();

      const eventRes = await request(app)
        .get(`/api/events/${futureEventId}`)
        .set('Authorization', `Bearer ${user1Token}`);
      expect(eventRes.body.event.seatsAvailable).toBe(5);
    });
  });
});
