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

      // Past event should not appear in default upcoming events list
      await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: 'PAST-2020',
          name: 'Retro Concert',
          venue: 'Old Hall',
          category: 'concert',
          dateTime: '2020-01-15T19:00:00.000Z',
          ticketPrice: 30,
          seatsAvailable: 50,
        });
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
  });

  describe('PUT /api/events/:id & DELETE /api/events/:id', () => {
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
  });
});
