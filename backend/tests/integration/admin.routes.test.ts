import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import bcrypt from 'bcryptjs';
import { createTestDatabase, type TestDbContext } from '../helpers/test-db';
import { createApp } from '../../src/app';
import { loadConfig } from '../../src/config/env';
import { PostgresUserRepository } from '../../src/repositories/user.repository';

describe('Admin Dashboard & Analytics Integration (/api/admin)', () => {
  let dbCtx: TestDbContext;
  let app: Express;
  let adminToken: string;
  let attendeeToken: string;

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
      name: 'System Admin',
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

    attendeeToken = (
      await request(app).post('/api/auth/register').send({
        name: 'Alice Attendee',
        email: 'alice@example.com',
        password: 'Password123!',
      })
    ).body.token;
  });

  afterEach(async () => {
    await dbCtx.cleanup();
  });

  it('should enforce authentication (401) and admin role (403) on GET /api/admin/dashboard', async () => {
    const unauth = await request(app).get('/api/admin/dashboard');
    expect(unauth.status).toBe(401);

    const forbidden = await request(app)
      .get('/api/admin/dashboard')
      .set('Authorization', `Bearer ${attendeeToken}`);
    expect(forbidden.status).toBe(403);
  });

  it('should compute accurate real summary, category distribution, booking trends, bookings, and attendees from PostgreSQL', async () => {
    // Create two events in distinct categories
    const concertRes = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'CON-1',
        name: 'Symphony Night',
        venue: 'Grand Hall',
        category: 'concert',
        dateTime: '2028-06-15T19:00:00.000Z',
        ticketPrice: 100,
        seatsAvailable: 50,
      });
    const concertId = concertRes.body.event.id;

    const sportsRes = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'SPT-1',
        name: 'Cup Finals',
        venue: 'Arena',
        category: 'sports',
        dateTime: '2028-07-20T18:00:00.000Z',
        ticketPrice: 60,
        seatsAvailable: 40,
      });
    const sportsId = sportsRes.body.event.id;

    // Second attendee
    const bobToken = (
      await request(app).post('/api/auth/register').send({
        name: 'Bob Attendee',
        email: 'bob@example.com',
        password: 'Password123!',
      })
    ).body.token;

    // Alice books 2 concert tickets ($200) and 1 sports ticket ($60, then cancels it)
    await request(app)
      .post(`/api/events/${concertId}/book`)
      .set('Authorization', `Bearer ${attendeeToken}`)
      .send({ tickets: 2 });

    const cancelBookRes = await request(app)
      .post(`/api/events/${sportsId}/book`)
      .set('Authorization', `Bearer ${attendeeToken}`)
      .send({ tickets: 1 });
    await request(app)
      .post(`/api/bookings/${cancelBookRes.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${attendeeToken}`);

    // Bob books 3 sports tickets ($180)
    await request(app)
      .post(`/api/events/${sportsId}/book`)
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ tickets: 3 });

    const dashRes = await request(app)
      .get('/api/admin/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(dashRes.status).toBe(200);
    expect(dashRes.body.summary).toEqual({
      totalEvents: 2,
      upcomingEvents: 2,
      totalBookings: 3,
      confirmedBookings: 2,
      cancelledBookings: 1,
      bookedSeats: 5, // 2 concert + 3 sports confirmed
      bookingValue: 380, // 200 + 180 confirmed
      totalAttendees: 2,
    });

    expect(dashRes.body.categoryDistribution).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          category: 'concert',
          eventCount: 1,
          availableSeats: 48,
          bookedSeats: 2,
          bookingValue: 200,
        }),
        expect.objectContaining({
          category: 'sports',
          eventCount: 1,
          availableSeats: 37,
          bookedSeats: 3,
          bookingValue: 180,
        }),
      ])
    );

    expect(dashRes.body.bookingTrends.length).toBeGreaterThanOrEqual(1);
    expect(dashRes.body.bookings).toHaveLength(3);
    expect(dashRes.body.bookings[0]).toMatchObject({
      userName: expect.any(String),
      userEmail: expect.any(String),
      eventName: expect.any(String),
    });

    expect(dashRes.body.attendees).toHaveLength(2);
    const aliceStats = dashRes.body.attendees.find(
      (a: { email: string }) => a.email === 'alice@example.com'
    );
    expect(aliceStats).toMatchObject({
      name: 'Alice Attendee',
      confirmedBookings: 1,
      cancelledBookings: 1,
      totalTickets: 2,
      totalSpent: 200,
    });
    expect(aliceStats.passwordHash).toBeUndefined();
  });
});
