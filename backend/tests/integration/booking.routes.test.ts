import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import bcrypt from 'bcryptjs';
import { createTestDatabase, type TestDbContext } from '../helpers/test-db';
import { createApp } from '../../src/app';
import { loadConfig } from '../../src/config/env';
import { SqliteUserRepository } from '../../src/repositories/user.repository';

describe('Bookings & Seat Inventory Integration (/api/events/:id/book, /add-seats, /api/bookings)', () => {
  let dbCtx: TestDbContext;
  let app: Express;
  let adminToken: string;
  let user1Token: string;
  let user2Token: string;
  let futureEventId: string;
  let pastEventId: string;

  beforeEach(async () => {
    dbCtx = createTestDatabase();
    const config = loadConfig({
      NODE_ENV: 'test',
      PORT: '4000',
      DATABASE_PATH: dbCtx.dbPath,
      JWT_SECRET: 'integration-test-jwt-secret-at-least-32-chars',
      JWT_EXPIRES_IN: '1h',
      CORS_ORIGIN: 'http://localhost:5173',
    });
    app = createApp({ dbManager: dbCtx.dbManager, config });

    const userRepo = new SqliteUserRepository(dbCtx.dbManager.db);
    userRepo.create({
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

    const pastRes = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'OLD-2021',
        name: 'Past Play',
        venue: 'City Theatre',
        category: 'theatre',
        dateTime: '2021-03-10T18:00:00.000Z',
        ticketPrice: 40,
        seatsAvailable: 20,
      });
    pastEventId = pastRes.body.event.id;
  });

  afterEach(() => {
    dbCtx.cleanup();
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

    it('should reject invalid ticket counts (0, negative, float, string) and leave seats unchanged', async () => {
      for (const badPayload of [{ tickets: 0 }, { tickets: -1 }, { tickets: 1.5 }, { tickets: '2' }, {}]) {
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

      const eventRes = await request(app)
        .get(`/api/events/${futureEventId}`)
        .set('Authorization', `Bearer ${user1Token}`);
      expect(eventRes.body.event.seatsAvailable).toBe(5);
    });

    it('should reject cancelling a booking for an event that has already started', async () => {
      // Seed a booking on the past event directly in SQLite to simulate a booking made before start
      dbCtx.dbManager.db
        .prepare(
          `INSERT INTO bookings (id, user_id, event_id, tickets, total_price, status, booked_at)
           VALUES (?, ?, ?, ?, ?, 'confirmed', ?)`
        )
        .run(
          'past-booking-1',
          (
            await request(app)
              .post('/api/auth/login')
              .send({ email: 'alice@example.com', password: 'Password123!' })
          ).body.user.id,
          pastEventId,
          2,
          80,
          '2021-01-01T10:00:00.000Z'
        );

      const res = await request(app)
        .post('/api/bookings/past-booking-1/cancel')
        .set('Authorization', `Bearer ${user1Token}`);
      expect(res.status).toBe(400);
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
  });
});
