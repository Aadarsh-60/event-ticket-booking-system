import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createTestDatabase, type TestDbContext } from '../helpers/test-db';
import { createApp } from '../../src/app';
import { loadConfig } from '../../src/config/env';

describe('Auth Routes Integration (/api/auth)', () => {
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

  describe('POST /api/auth/register', () => {
    it('should register a user and return 201 with user profile and JWT token', async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: 'Jane Doe',
        email: 'jane@example.com',
        password: 'StrongPassword123',
      });

      expect(res.status).toBe(201);
      expect(res.body.user).toMatchObject({
        name: 'Jane Doe',
        email: 'jane@example.com',
        role: 'user',
      });
      expect(res.body.user.id).toBeTypeOf('string');
      expect(res.body.user.passwordHash).toBeUndefined();
      expect(res.body.token).toBeTypeOf('string');
    });

    it('should ignore attempts to escalate role to admin via public registration', async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: 'Sneaky User',
        email: 'sneaky@example.com',
        password: 'StrongPassword123',
        role: 'admin',
      });

      expect(res.status).toBe(201);
      expect(res.body.user.role).toBe('user');
    });

    it('should return 409 when registering with an existing email (case-insensitive)', async () => {
      await request(app).post('/api/auth/register').send({
        name: 'Jane Doe',
        email: 'jane@example.com',
        password: 'StrongPassword123',
      });

      const dupRes = await request(app).post('/api/auth/register').send({
        name: 'Another Jane',
        email: 'JANE@example.com',
        password: 'StrongPassword123',
      });

      expect(dupRes.status).toBe(409);
      expect(dupRes.body.error.code).toBe('CONFLICT');
    });

    it('should return 400 for invalid email, weak/long/XSS inputs, or missing fields', async () => {
      const badEmail = await request(app).post('/api/auth/register').send({
        name: 'Jane',
        email: 'not-an-email',
        password: 'StrongPassword123',
      });
      expect(badEmail.status).toBe(400);

      const weakPw = await request(app).post('/api/auth/register').send({
        name: 'Jane',
        email: 'jane@example.com',
        password: 'passwordonly',
      });
      expect(weakPw.status).toBe(400);

      const over72Bytes = await request(app).post('/api/auth/register').send({
        name: 'Jane',
        email: 'jane@example.com',
        password: `Aa1${'x'.repeat(70)}`,
      });
      expect(over72Bytes.status).toBe(400);

      const xssName = await request(app).post('/api/auth/register').send({
        name: '<script>alert(1)</script>',
        email: 'jane@example.com',
        password: 'StrongPassword123',
      });
      expect(xssName.status).toBe(400);

      const missingName = await request(app).post('/api/auth/register').send({
        email: 'jane@example.com',
        password: 'StrongPassword123',
      });
      expect(missingName.status).toBe(400);
    });

    it('should normalize spaced/mixed-case emails and safely resolve concurrent duplicate registrations', async () => {
      const [r1, r2] = await Promise.all([
        request(app).post('/api/auth/register').send({
          name: 'Race User One',
          email: '  Race.User@Example.COM  ',
          password: 'StrongPassword123',
        }),
        request(app).post('/api/auth/register').send({
          name: 'Race User Two',
          email: 'race.user@example.com',
          password: 'StrongPassword123',
        }),
      ]);

      const statuses = [r1.status, r2.status].sort();
      expect(statuses).toEqual([201, 409]);
      const created = r1.status === 201 ? r1.body : r2.body;
      expect(created.user.email).toBe('race.user@example.com');
    });
  });

  describe('Session revocation, disabled/deleted users, and rate limiting', () => {
    it('should invalidate active JWTs upon logout and reject deleted or disabled users (401)', async () => {
      const reg = await request(app).post('/api/auth/register').send({
        name: 'Session Tester',
        email: 'session.tester@example.com',
        password: 'StrongPassword123',
      });
      const token = reg.body.token;
      const userId = reg.body.user.id;

      const logoutRes = await request(app)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${token}`);
      expect(logoutRes.status).toBe(200);

      // Old token immediately rejected
      const afterLogout = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`);
      expect(afterLogout.status).toBe(401);

      // Fresh login works
      const freshLogin = await request(app).post('/api/auth/login').send({
        email: 'session.tester@example.com',
        password: 'StrongPassword123',
      });
      expect(freshLogin.status).toBe(200);
      const freshToken = freshLogin.body.token;

      // Disabling user immediately blocks protected routes & new logins
      await dbCtx.dbManager.query(`UPDATE users SET is_active = FALSE WHERE id = $1`, [userId]);
      const disabledMe = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${freshToken}`);
      expect(disabledMe.status).toBe(401);

      const disabledLogin = await request(app).post('/api/auth/login').send({
        email: 'session.tester@example.com',
        password: 'StrongPassword123',
      });
      expect(disabledLogin.status).toBe(401);

      // Deleted user blocked on protected endpoints
      await dbCtx.dbManager.query(`DELETE FROM users WHERE id = $1`, [userId]);
      const deletedRes = await request(app)
        .get('/api/events')
        .set('Authorization', `Bearer ${freshToken}`);
      expect(deletedRes.status).toBe(401);
    });

    it('should return 429 Too Many Requests when exceeding auth rate limit', async () => {
      const strictConfig = loadConfig({
        NODE_ENV: 'test',
        PORT: '4000',
        DATABASE_URL: dbCtx.databaseUrl,
        JWT_SECRET: 'integration-test-jwt-secret-at-least-32-chars',
        JWT_EXPIRES_IN: '1h',
        CORS_ORIGIN: 'http://localhost:5173',
        AUTH_RATE_LIMIT_MAX: '2',
        AUTH_RATE_LIMIT_WINDOW_MS: '60000',
      });
      const rateLimitedApp = createApp({ dbManager: dbCtx.dbManager, config: strictConfig });

      const attempt1 = await request(rateLimitedApp).post('/api/auth/login').send({
        email: 'nobody@example.com',
        password: 'WrongPassword1',
      });
      expect(attempt1.status).toBe(401);

      const attempt2 = await request(rateLimitedApp).post('/api/auth/login').send({
        email: 'nobody@example.com',
        password: 'WrongPassword1',
      });
      expect(attempt2.status).toBe(401);

      const blocked = await request(rateLimitedApp).post('/api/auth/login').send({
        email: 'nobody@example.com',
        password: 'WrongPassword1',
      });
      expect(blocked.status).toBe(429);
      expect(blocked.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
      expect(blocked.headers['retry-after']).toBeDefined();
    });
  });

  describe('POST /api/auth/login', () => {
    beforeEach(async () => {
      await request(app).post('/api/auth/register').send({
        name: 'John Smith',
        email: 'john@example.com',
        password: 'MySecretPassword99',
      });
    });

    it('should log in an existing user and return 200 with JWT token', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: 'john@example.com',
        password: 'MySecretPassword99',
      });

      expect(res.status).toBe(200);
      expect(res.body.user.email).toBe('john@example.com');
      expect(res.body.user.passwordHash).toBeUndefined();
      expect(res.body.token).toBeTypeOf('string');
    });

    it('should return 401 on wrong password or unregistered email', async () => {
      const wrongPw = await request(app).post('/api/auth/login').send({
        email: 'john@example.com',
        password: 'WrongPassword',
      });
      expect(wrongPw.status).toBe(401);

      const unknown = await request(app).post('/api/auth/login').send({
        email: 'nobody@example.com',
        password: 'MySecretPassword99',
      });
      expect(unknown.status).toBe(401);
    });

    it('should return 400 when request body fails validation or has malformed JSON', async () => {
      const missingFields = await request(app).post('/api/auth/login').send({
        email: 'john@example.com',
      });
      expect(missingFields.status).toBe(400);

      const malformedJson = await request(app)
        .post('/api/auth/login')
        .set('Content-Type', 'application/json')
        .send('{"email": "broken');
      expect(malformedJson.status).toBe(400);
    });
  });

  describe('GET /api/auth/me & PATCH /api/auth/me', () => {
    it('should fetch and update authenticated user profile name and password', async () => {
      const reg = await request(app).post('/api/auth/register').send({
        name: 'Profile User',
        email: 'profile@example.com',
        password: 'InitialPassword123!',
      });
      const token = reg.body.token;

      const meRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body.user.email).toBe('profile@example.com');
      expect(meRes.body.user.passwordHash).toBeUndefined();

      // Update name only
      const nameUpdate = await request(app)
        .patch('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Updated Profile Name' });
      expect(nameUpdate.status).toBe(200);
      expect(nameUpdate.body.user.name).toBe('Updated Profile Name');

      // Wrong current password rejected
      const badPw = await request(app)
        .patch('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .send({
          currentPassword: 'WrongPassword!',
          newPassword: 'NewStrongPassword123!',
        });
      expect(badPw.status).toBe(401);

      // Correct current password updates password
      const goodPw = await request(app)
        .patch('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .send({
          currentPassword: 'InitialPassword123!',
          newPassword: 'NewStrongPassword123!',
        });
      expect(goodPw.status).toBe(200);

      const loginNew = await request(app).post('/api/auth/login').send({
        email: 'profile@example.com',
        password: 'NewStrongPassword123!',
      });
      expect(loginNew.status).toBe(200);
    });
  });
});
