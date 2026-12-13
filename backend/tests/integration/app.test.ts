import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createTestDatabase, type TestDbContext } from '../helpers/test-db';
import { createApp } from '../../src/app';
import { loadConfig } from '../../src/config/env';

describe('App Health, 404 & Query Validation (Integration)', () => {
  let dbCtx: TestDbContext;
  let app: Express;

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
  });

  afterEach(async () => {
    await dbCtx.cleanup();
  });

  it('should return 200 on GET /api/health and 404 on unknown endpoints', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ status: 'ok' });

    const notFound = await request(app).get('/api/nonexistent-endpoint');
    expect(notFound.status).toBe(404);
    expect(notFound.body.error.code).toBe('NOT_FOUND');
  });

  it('should return 400 when search query parameters are invalid', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Tester',
      email: 'tester@example.com',
      password: 'Password123!',
    });

    const badQuery = await request(app)
      .get('/api/events/search?minPrice=-10')
      .set('Authorization', `Bearer ${reg.body.token}`);

    expect(badQuery.status).toBe(400);
    expect(badQuery.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('should serve upcoming events on public GET /api/public/events without exposing past events', async () => {
    await dbCtx.dbManager.query(
      `INSERT INTO events (id, event_code, name, venue, category, date_time, ticket_price, total_seats, seats_available)
       VALUES
         ('pub-future', 'PUB-FUT', 'Upcoming Music Fest', 'Central Park', 'concert', '2099-05-01T18:00:00.000Z', 55, 100, 100),
         ('pub-past', 'PUB-PAST', 'Old Music Fest', 'Old Arena', 'concert', '2020-01-01T18:00:00.000Z', 30, 50, 50)`
    );

    const res = await request(app).get('/api/public/events');
    expect(res.status).toBe(200);
    expect(res.body.events).toHaveLength(1);
    expect(res.body.events[0]).toMatchObject({
      id: 'pub-future',
      eventCode: 'PUB-FUT',
      name: 'Upcoming Music Fest',
    });

    // Protected /api/events must still require authentication
    const protectedRes = await request(app).get('/api/events');
    expect(protectedRes.status).toBe(401);
  });

  it('should attach and echo X-Request-Id, reject oversized payloads (> 100kb), restrict CORS, and return 503 on DB outage', async () => {
    const reqIdRes = await request(app)
      .get('/api/health')
      .set('X-Request-Id', 'trace-abc-123');
    expect(reqIdRes.status).toBe(200);
    expect(reqIdRes.headers['x-request-id']).toBe('trace-abc-123');

    const generatedIdRes = await request(app).get('/api/health');
    expect(generatedIdRes.headers['x-request-id']).toBeTruthy();

    const allowedCors = await request(app)
      .get('/api/health')
      .set('Origin', 'http://localhost:5173');
    expect(allowedCors.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    const trailingSlashCorsApp = createApp({
      dbManager: dbCtx.dbManager,
      config: loadConfig({
        NODE_ENV: 'test',
        PORT: '4000',
        DATABASE_URL: dbCtx.databaseUrl,
        JWT_SECRET: 'integration-test-jwt-secret-at-least-32-chars',
        JWT_EXPIRES_IN: '1h',
        CORS_ORIGIN: ' https://eventpass.vercel.app/ , http://localhost:5173/ ',
      }),
    });
    const normalizedCors = await request(trailingSlashCorsApp)
      .get('/api/health')
      .set('Origin', 'https://eventpass.vercel.app');
    expect(normalizedCors.headers['access-control-allow-origin']).toBe(
      'https://eventpass.vercel.app'
    );

    const blockedCors = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil.example.com');
    expect(blockedCors.headers['access-control-allow-origin']).toBeUndefined();

    const oversizedPayload = { email: 'a@b.com', password: 'Password1!', padding: 'x'.repeat(120 * 1024) };
    const tooLargeRes = await request(app).post('/api/auth/login').send(oversizedPayload);
    expect([413, 400]).toContain(tooLargeRes.status);

    await dbCtx.dbManager.close();
    const downHealth = await request(app).get('/api/health');
    expect(downHealth.status).toBe(503);
    expect(downHealth.body.status).toBe('error');
  });
});
