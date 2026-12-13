import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createTestDatabase, type TestDbContext } from '../helpers/test-db';
import { createApp } from '../../src/app';
import { loadConfig } from '../../src/config/env';
import { PostgresUserRepository } from '../../src/repositories/user.repository';
import bcrypt from 'bcryptjs';

describe('Events Routes Integration (/api/events)', () => {
  let dbCtx: TestDbContext;
  let app: Express;
  let adminToken: string;
  let userToken: string;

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

    // Seed an admin user directly in DB and obtain JWT via login
    const userRepo = new PostgresUserRepository(dbCtx.dbManager);
    await userRepo.create({
      id: 'admin-1',
      name: 'Admin User',
      email: 'admin@example.com',
      passwordHash: await bcrypt.hash('AdminPass123!', 4),
      role: 'admin',
    });

    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@example.com',
      password: 'AdminPass123!',
    });
    adminToken = adminLogin.body.token;

    // Register a regular user
    const userReg = await request(app).post('/api/auth/register').send({
      name: 'Regular User',
      email: 'user@example.com',
      password: 'UserPass123!',
    });
    userToken = userReg.body.token;
  });

  afterEach(async () => {
    await dbCtx.cleanup();
  });

  const sampleEvent = {
    eventCode: 'CON-2027-01',
    name: 'Symphony Under the Stars',
    venue: 'Grand Amphitheatre',
    category: 'concert',
    dateTime: '2027-06-20T19:00:00.000Z',
    ticketPrice: 75,
    seatsAvailable: 120,
  };

  describe('Authentication & Authorization', () => {
    it('should require authentication on all event endpoints', async () => {
      const listRes = await request(app).get('/api/events');
      expect(listRes.status).toBe(401);

      const searchRes = await request(app).get('/api/events/search');
      expect(searchRes.status).toBe(401);

      const createRes = await request(app).post('/api/events').send(sampleEvent);
      expect(createRes.status).toBe(401);
    });

    it('should forbid non-admin users from creating, updating, or deleting events (403)', async () => {
      const createRes = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${userToken}`)
        .send(sampleEvent);
      expect(createRes.status).toBe(403);

      const created = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(sampleEvent);

      const updateRes = await request(app)
        .put(`/api/events/${created.body.event.id}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ name: 'Hacked' });
      expect(updateRes.status).toBe(403);

      const deleteRes = await request(app)
        .delete(`/api/events/${created.body.event.id}`)
        .set('Authorization', `Bearer ${userToken}`);
      expect(deleteRes.status).toBe(403);
    });
  });

  describe('POST /api/events', () => {
    it('should allow admin to create an event and reject duplicate eventCode with 409', async () => {
      const res = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(sampleEvent);

      expect(res.status).toBe(201);
      expect(res.body.event).toMatchObject({
        eventCode: 'CON-2027-01',
        name: 'Symphony Under the Stars',
        venue: 'Grand Amphitheatre',
        category: 'concert',
        ticketPrice: 75,
        seatsAvailable: 120,
      });

      const dup = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...sampleEvent, eventCode: 'con-2027-01', name: 'Duplicate Code Event' });
      expect(dup.status).toBe(409);
    });

    it('should reject invalid price, negative/decimal seats, or invalid dateTime with 400', async () => {
      const badPrice = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...sampleEvent, ticketPrice: -10 });
      expect(badPrice.status).toBe(400);

      const decimalSeats = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...sampleEvent, seatsAvailable: 10.5 });
      expect(decimalSeats.status).toBe(400);

      const zeroSeats = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...sampleEvent, seatsAvailable: 0 });
      expect(zeroSeats.status).toBe(400);

      const pastDate = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...sampleEvent, dateTime: '2020-01-01T19:00:00.000Z' });
      expect(pastDate.status).toBe(400);

      const xssVenue = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...sampleEvent, venue: '<img src=x onerror=alert(1)>' });
      expect(xssVenue.status).toBe(400);

      const badDate = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...sampleEvent, dateTime: 'not-a-date' });
      expect(badDate.status).toBe(400);
    });
  });

  describe('GET /api/events and GET /api/events/search', () => {
    beforeEach(async () => {
      await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(sampleEvent);

      await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: 'TECH-2027',
          name: 'AI & Cloud Summit',
          venue: 'Metro Convention Center',
          category: 'conference',
          dateTime: '2027-09-10T09:00:00.000Z',
          ticketPrice: 250,
          seatsAvailable: 300,
        });

      // Historical past event seeded directly in PostgreSQL; should not appear to buyers
      await dbCtx.dbManager.query(
        `INSERT INTO events (id, event_code, name, venue, category, date_time, ticket_price, total_seats, seats_available, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'scheduled')`,
        [
          'past-evt-1',
          'PAST-2020',
          'Retro Concert',
          'Old Hall',
          'concert',
          '2020-01-15T19:00:00.000Z',
          30,
          50,
          50,
        ]
      );
    });

    it('should return only upcoming events sorted chronologically on GET /api/events', async () => {
      const res = await request(app)
        .get('/api/events')
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.events).toHaveLength(2);
      expect(res.body.events[0].eventCode).toBe('CON-2027-01');
      expect(res.body.events[1].eventCode).toBe('TECH-2027');
    });

    it('should filter events by name, venue, category, date range, and price range', async () => {
      const byCategory = await request(app)
        .get('/api/events/search?category=conference')
        .set('Authorization', `Bearer ${userToken}`);
      expect(byCategory.status).toBe(200);
      expect(byCategory.body.events).toHaveLength(1);
      expect(byCategory.body.events[0].eventCode).toBe('TECH-2027');

      const byPrice = await request(app)
        .get('/api/events/search?minPrice=50&maxPrice=100')
        .set('Authorization', `Bearer ${userToken}`);
      expect(byPrice.status).toBe(200);
      expect(byPrice.body.events).toHaveLength(1);
      expect(byPrice.body.events[0].eventCode).toBe('CON-2027-01');

      const byDateRange = await request(app)
        .get('/api/events/search?startDate=2027-09-01&endDate=2027-09-30')
        .set('Authorization', `Bearer ${userToken}`);
      expect(byDateRange.status).toBe(200);
      expect(byDateRange.body.events).toHaveLength(1);
      expect(byDateRange.body.events[0].eventCode).toBe('TECH-2027');

      const byNameAndVenue = await request(app)
        .get('/api/events/search?name=symphony&venue=amphitheatre')
        .set('Authorization', `Bearer ${userToken}`);
      expect(byNameAndVenue.status).toBe(200);
      expect(byNameAndVenue.body.events).toHaveLength(1);
    });

    it('should safely handle SQL LIKE wildcards (% and _) in search queries', async () => {
      const res = await request(app)
        .get('/api/events/search?name=%25')
        .set('Authorization', `Bearer ${userToken}`);
      expect(res.status).toBe(200);
      expect(res.body.events).toHaveLength(0);
    });

    it('should support server-side sorting, pagination, invalid param rejection (400), and block non-admins from includePast', async () => {
      const sorted = await request(app)
        .get('/api/events/search?sortBy=ticketPrice&sortOrder=desc&page=1&limit=1')
        .set('Authorization', `Bearer ${userToken}`);
      expect(sorted.status).toBe(200);
      expect(sorted.body.events).toHaveLength(1);
      expect(sorted.body.events[0].eventCode).toBe('TECH-2027');
      expect(sorted.body.pagination).toEqual({
        total: 2,
        page: 1,
        limit: 1,
        totalPages: 2,
      });

      const attendeePast = await request(app)
        .get('/api/events/search?includePast=true')
        .set('Authorization', `Bearer ${userToken}`);
      expect(attendeePast.status).toBe(200);
      expect(attendeePast.body.events).toHaveLength(2);

      const adminPast = await request(app)
        .get('/api/events/search?includePast=true')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminPast.status).toBe(200);
      expect(adminPast.body.events).toHaveLength(3);

      const badSort = await request(app)
        .get('/api/events/search?sortBy=password_hash')
        .set('Authorization', `Bearer ${userToken}`);
      expect(badSort.status).toBe(400);

      const badPage = await request(app)
        .get('/api/events?page=0&limit=500')
        .set('Authorization', `Bearer ${userToken}`);
      expect(badPage.status).toBe(400);
    });
  });

  describe('PUT /api/events/:id, POST /api/events/:id/cancel & DELETE /api/events/:id', () => {
    it('should update an event and reject colliding eventCode on update', async () => {
      const e1 = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(sampleEvent);

      const e2 = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...sampleEvent, eventCode: 'CON-2027-02', name: 'Jazz Evening' });

      const updated = await request(app)
        .put(`/api/events/${e1.body.event.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Symphony Deluxe', ticketPrice: 95 });
      expect(updated.status).toBe(200);
      expect(updated.body.event.name).toBe('Symphony Deluxe');
      expect(updated.body.event.ticketPrice).toBe(95);

      const collision = await request(app)
        .put(`/api/events/${e1.body.event.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ eventCode: e2.body.event.eventCode });
      expect(collision.status).toBe(409);
    });

    it('should delete an event and return 404 for subsequent lookups', async () => {
      const created = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(sampleEvent);

      const del = await request(app)
        .delete(`/api/events/${created.body.event.id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(del.status).toBe(200);

      const getAfter = await request(app)
        .get(`/api/events/${created.body.event.id}`)
        .set('Authorization', `Bearer ${userToken}`);
      expect(getAfter.status).toBe(404);
    });

    it('should reject invalid resource IDs (400), prevent capacity reduction below reserved seats (409), prevent deleting events with bookings (409), and cancel events cleanly', async () => {
      const badId = await request(app)
        .get('/api/events/bad;drop%20table')
        .set('Authorization', `Bearer ${userToken}`);
      expect(badId.status).toBe(400);

      const created = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...sampleEvent, seatsAvailable: 20 });
      const eventId = created.body.event.id;

      // Book 12 seats
      const bookingRes = await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ tickets: 12 });
      expect(bookingRes.status).toBe(201);

      // Admin tries to reduce capacity below reserved 12 seats -> 409
      const underCapacity = await request(app)
        .put(`/api/events/${eventId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ totalSeats: 10 });
      expect(underCapacity.status).toBe(409);

      // Admin increases capacity cleanly to 30 -> 18 available
      const raiseCapacity = await request(app)
        .put(`/api/events/${eventId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ totalSeats: 30 });
      expect(raiseCapacity.status).toBe(200);
      expect(raiseCapacity.body.event.totalSeats).toBe(30);
      expect(raiseCapacity.body.event.seatsAvailable).toBe(18);

      // Admin tries to delete an event with confirmed bookings -> 409
      const blockedDelete = await request(app)
        .delete(`/api/events/${eventId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(blockedDelete.status).toBe(409);

      // Attendee cannot cancel event (403)
      const userCancel = await request(app)
        .post(`/api/events/${eventId}/cancel`)
        .set('Authorization', `Bearer ${userToken}`);
      expect(userCancel.status).toBe(403);

      // Admin cancels event -> atomically cancels active bookings, restores seats, hides from public feed
      const adminCancel = await request(app)
        .post(`/api/events/${eventId}/cancel`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminCancel.status).toBe(200);
      expect(adminCancel.body.event.status).toBe('cancelled');
      expect(adminCancel.body.cancelledBookingsCount).toBe(1);

      // Subsequent modification rejected
      const editCancelled = await request(app)
        .put(`/api/events/${eventId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Should Fail' });
      expect(editCancelled.status).toBe(409);

      // Subsequent booking on cancelled event rejected
      const bookCancelled = await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ tickets: 1 });
      expect(bookCancelled.status).toBe(409);

      // User's booking is now marked cancelled cleanly
      const myBookings = await request(app)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${userToken}`);
      expect(myBookings.body.bookings[0].status).toBe('cancelled');
    });
  });
});
