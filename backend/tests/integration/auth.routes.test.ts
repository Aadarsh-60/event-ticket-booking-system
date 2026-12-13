import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createTestDatabase, type TestDbContext } from '../helpers/test-db';
import { createApp } from '../../src/app';
import { loadConfig } from '../../src/config/env';
import { DatabaseManager } from '../../src/db/database';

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

  describe('Refresh Cookies, Token Rotation, Multi-Device Sessions, CSRF, & Restart Persistence', () => {
    const extractCookiePair = (setCookieHeader: string[] | string | undefined, name: string): string => {
      const headers = Array.isArray(setCookieHeader)
        ? setCookieHeader
        : setCookieHeader
          ? [setCookieHeader]
          : [];
      const match = headers.find((h) => h.startsWith(`${name}=`));
      expect(match).toBeDefined();
      return match!.split(';')[0];
    };

    it('should issue HttpOnly SameSite=Lax refresh cookies without exposing refreshToken in JSON and enforce no-store headers', async () => {
      const reg = await request(app).post('/api/auth/register').send({
        name: 'Cookie Holder',
        email: 'cookie@example.com',
        password: 'StrongPassword123!',
      });
      expect(reg.status).toBe(201);
      expect(reg.body.accessToken).toBe(reg.body.token);
      expect(reg.body.refreshToken).toBeUndefined();
      expect(reg.headers['cache-control']).toContain('no-store');

      const setCookies = reg.headers['set-cookie'] as unknown as string[] | undefined;
      expect(Array.isArray(setCookies)).toBe(true);
      const refreshCookieHeader = setCookies!.find((c) => c.startsWith('ep_refresh_token='));
      expect(refreshCookieHeader).toBeDefined();
      expect(refreshCookieHeader).toContain('HttpOnly');
      expect(refreshCookieHeader).toContain('SameSite=Lax');
      expect(refreshCookieHeader).toContain('Path=/api/auth');
    });

    it('should rotate refresh tokens via POST /api/auth/refresh, coalesce concurrent refreshes, and revoke family on reuse', async () => {
      const reg = await request(app).post('/api/auth/register').send({
        name: 'Rotation User',
        email: 'rotate@example.com',
        password: 'StrongPassword123!',
      });
      const initialCookie = extractCookiePair(reg.headers['set-cookie'], 'ep_refresh_token');

      // Concurrent refreshes with the same cookie should coalesce cleanly
      const [c1, c2] = await Promise.all([
        request(app)
          .post('/api/auth/refresh')
          .set('Origin', 'http://localhost:5173')
          .set('Cookie', initialCookie),
        request(app)
          .post('/api/auth/refresh')
          .set('Origin', 'http://localhost:5173')
          .set('Cookie', initialCookie),
      ]);
      expect(c1.status).toBe(200);
      expect(c2.status).toBe(200);
      expect(c1.headers['cache-control']).toContain('no-store');
      expect(c1.body.accessToken).toBeTruthy();

      const rotatedCookie = extractCookiePair(c1.headers['set-cookie'], 'ep_refresh_token');
      expect(rotatedCookie).not.toBe(initialCookie);

      // Reusing initial cookie AFTER rotation triggers reuse detection and revokes entire session family
      const reuseAttempt = await request(app)
        .post('/api/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', initialCookie);
      expect(reuseAttempt.status).toBe(401);
      expect(extractCookiePair(reuseAttempt.headers['set-cookie'], 'ep_refresh_token')).toBe(
        'ep_refresh_token='
      );

      // Both the rotated cookie AND the issued access token from that family are now revoked
      const blockedRotatedRefresh = await request(app)
        .post('/api/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', rotatedCookie);
      expect(blockedRotatedRefresh.status).toBe(401);

      const blockedAccessToken = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${c1.body.accessToken}`);
      expect(blockedAccessToken.status).toBe(401);
    });

    it('should isolate multi-device sessions across /logout and revoke all devices on /logout-all', async () => {
      await request(app).post('/api/auth/register').send({
        name: 'Multi Device User',
        email: 'devices@example.com',
        password: 'StrongPassword123!',
      });

      const device1 = await request(app).post('/api/auth/login').send({
        email: 'devices@example.com',
        password: 'StrongPassword123!',
      });
      const device2 = await request(app).post('/api/auth/login').send({
        email: 'devices@example.com',
        password: 'StrongPassword123!',
      });
      const cookie1 = extractCookiePair(device1.headers['set-cookie'], 'ep_refresh_token');
      const cookie2 = extractCookiePair(device2.headers['set-cookie'], 'ep_refresh_token');

      // Device 1 logs out using refresh cookie even if access token wasn't supplied or expired
      const logout1 = await request(app)
        .post('/api/auth/logout')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', cookie1);
      expect(logout1.status).toBe(200);
      expect(extractCookiePair(logout1.headers['set-cookie'], 'ep_refresh_token')).toBe(
        'ep_refresh_token='
      );

      // Device 1 is revoked immediately
      const d1Me = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${device1.body.token}`);
      expect(d1Me.status).toBe(401);
      const d1Refresh = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', cookie1);
      expect(d1Refresh.status).toBe(401);

      // Device 2 remains completely valid!
      const d2Me = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${device2.body.token}`);
      expect(d2Me.status).toBe(200);

      // Device 3 signs in, then Device 2 calls /api/auth/logout-all
      const device3 = await request(app).post('/api/auth/login').send({
        email: 'devices@example.com',
        password: 'StrongPassword123!',
      });
      const cookie3 = extractCookiePair(device3.headers['set-cookie'], 'ep_refresh_token');

      const logoutAllRes = await request(app)
        .post('/api/auth/logout-all')
        .set('Origin', 'http://localhost:5173')
        .set('Authorization', `Bearer ${device2.body.token}`)
        .set('Cookie', cookie2);
      expect(logoutAllRes.status).toBe(200);
      expect(extractCookiePair(logoutAllRes.headers['set-cookie'], 'ep_refresh_token')).toBe(
        'ep_refresh_token='
      );

      // Both Device 2 and Device 3 access & refresh tokens are now rejected
      expect(
        (await request(app).get('/api/auth/me').set('Authorization', `Bearer ${device2.body.token}`))
          .status
      ).toBe(401);
      expect(
        (await request(app).get('/api/auth/me').set('Authorization', `Bearer ${device3.body.token}`))
          .status
      ).toBe(401);
      expect((await request(app).post('/api/auth/refresh').set('Cookie', cookie3)).status).toBe(401);
    });

    it('should block cross-site CSRF requests on cookie auth endpoints and persist sessions across backend restarts', async () => {
      const reg = await request(app).post('/api/auth/register').send({
        name: 'Restart User',
        email: 'restart@example.com',
        password: 'StrongPassword123!',
      });
      const cookie = extractCookiePair(reg.headers['set-cookie'], 'ep_refresh_token');

      // Cross-origin CSRF attempts rejected with 403 without consuming session
      const csrfOrigin = await request(app)
        .post('/api/auth/refresh')
        .set('Origin', 'https://evil-attacker.example')
        .set('Cookie', cookie);
      expect(csrfOrigin.status).toBe(403);

      const csrfReferer = await request(app)
        .post('/api/auth/logout')
        .set('Referer', 'https://evil-attacker.example/phish.html')
        .set('Cookie', cookie);
      expect(csrfReferer.status).toBe(403);

      // Simulated backend process restart (new pool + new Express app against same DB schema)
      await dbCtx.dbManager.close();
      const restartedDb = new DatabaseManager(dbCtx.databaseUrl, { schema: dbCtx.schema });
      try {
        const restartedConfig = loadConfig({
          NODE_ENV: 'test',
          PORT: '4000',
          DATABASE_URL: dbCtx.databaseUrl,
          JWT_SECRET: 'integration-test-jwt-secret-at-least-32-chars',
          CORS_ORIGIN: 'http://localhost:5173',
        });
        const restartedApp = createApp({ dbManager: restartedDb, config: restartedConfig });

        const afterRestartRefresh = await request(restartedApp)
          .post('/api/auth/refresh')
          .set('Origin', 'http://localhost:5173')
          .set('Cookie', cookie);
        expect(afterRestartRefresh.status).toBe(200);
        expect(afterRestartRefresh.body.user.email).toBe('restart@example.com');
        expect(afterRestartRefresh.body.expiresIn).toBe('15m');
      } finally {
        await restartedDb.close();
      }
    });

    it('should issue SameSite=None; Secure cookies when COOKIE_SAME_SITE=none for split-domain deployments', async () => {
      const crossConfig = loadConfig({
        NODE_ENV: 'production',
        PORT: '4000',
        DATABASE_URL: dbCtx.databaseUrl,
        JWT_SECRET: 'integration-test-jwt-secret-at-least-32-chars',
        CORS_ORIGIN: 'https://eventpass.vercel.app',
        COOKIE_SAME_SITE: 'none',
        TRUST_PROXY: 'true',
      });
      const crossApp = createApp({ dbManager: dbCtx.dbManager, config: crossConfig });

      const reg = await request(crossApp)
        .post('/api/auth/register')
        .set('Origin', 'https://eventpass.vercel.app')
        .send({
          name: 'Cross Site User',
          email: 'cross@example.com',
          password: 'StrongPassword123!',
        });
      expect(reg.status).toBe(201);
      const setCookies = reg.headers['set-cookie'] as unknown as string[];
      const cookie = setCookies.find((c) => c.startsWith('ep_refresh_token='));
      expect(cookie).toContain('SameSite=None');
      expect(cookie).toContain('Secure');
      expect(cookie).toContain('HttpOnly');
    });
  });
});
