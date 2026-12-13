import type { NextFunction, Request, Response } from 'express';
import { UnauthorizedError } from '../domain/errors';
import type { SessionClientMetadata } from '../domain/types';
import type { AuthResponse, AuthService } from '../services/auth.service';
import {
  buildClearRefreshCookieHeader,
  buildRefreshCookieHeader,
  parseCookieHeader,
  REFRESH_COOKIE_NAME,
  type CookieSameSite,
} from '../utils/cookies';

export interface AuthCookieConfig {
  cookieSecure?: boolean;
  cookieSameSite?: CookieSameSite;
  refreshTokenExpiresDays?: number;
}

export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly cookieConfig: AuthCookieConfig = {}
  ) {}

  public register = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.authService.register(req.body, this.getClientMetadata(req));
      this.setRefreshCookie(res, result.refreshToken);
      res.status(201).json(this.sanitizeAuthResult(result));
    } catch (error) {
      next(error);
    }
  };

  public login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.authService.login(req.body, this.getClientMetadata(req));
      this.setRefreshCookie(res, result.refreshToken);
      res.status(200).json(this.sanitizeAuthResult(result));
    } catch (error) {
      next(error);
    }
  };

  public refresh = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const cookies = parseCookieHeader(req.headers.cookie);
      const refreshToken = cookies[REFRESH_COOKIE_NAME];
      if (!refreshToken) {
        this.clearRefreshCookie(res);
        throw new UnauthorizedError('Refresh token missing');
      }

      const result = await this.authService.refreshSession(
        refreshToken,
        this.getClientMetadata(req)
      );
      this.setRefreshCookie(res, result.refreshToken);
      res.status(200).json(this.sanitizeAuthResult(result));
    } catch (error) {
      this.clearRefreshCookie(res);
      next(error);
    }
  };

  public logout = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const cookies = parseCookieHeader(req.headers.cookie);
      const refreshToken = cookies[REFRESH_COOKIE_NAME];
      this.clearRefreshCookie(res);

      if (refreshToken) {
        await this.authService.logoutByRefreshToken(refreshToken);
      }

      const authHeader = req.headers.authorization;
      if (authHeader?.startsWith('Bearer ')) {
        const accessToken = authHeader.slice(7).trim();
        if (accessToken) {
          try {
            const payload = await this.authService.authenticateToken(accessToken);
            if (payload.sid) {
              await this.authService.logoutSessionFamily(payload.sid);
            } else if (!refreshToken) {
              await this.authService.logout(payload.sub);
            }
          } catch {
            // Access token may already be expired; cookie session revocation above still succeeds.
          }
        }
      }

      res.status(200).json({ message: 'Logged out successfully' });
    } catch (error) {
      next(error);
    }
  };

  public logoutAll = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }
      await this.authService.logoutAll(req.user.sub);
      this.clearRefreshCookie(res);
      res.status(200).json({ message: 'Logged out from all devices' });
    } catch (error) {
      next(error);
    }
  };

  public me = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }
      const user = await this.authService.getProfile(req.user.sub);
      res.status(200).json({ user });
    } catch (error) {
      next(error);
    }
  };

  public updateMe = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }
      const user = await this.authService.updateProfile(req.user.sub, req.body);
      res.status(200).json({ user });
    } catch (error) {
      next(error);
    }
  };

  private setRefreshCookie(res: Response, refreshToken?: string): void {
    if (!refreshToken) {
      return;
    }
    const maxAgeSeconds = (this.cookieConfig.refreshTokenExpiresDays ?? 7) * 24 * 60 * 60;
    res.setHeader(
      'Set-Cookie',
      buildRefreshCookieHeader(refreshToken, {
        maxAgeSeconds,
        secure: Boolean(this.cookieConfig.cookieSecure),
        sameSite: this.cookieConfig.cookieSameSite,
      })
    );
  }

  private clearRefreshCookie(res: Response): void {
    res.setHeader(
      'Set-Cookie',
      buildClearRefreshCookieHeader(
        Boolean(this.cookieConfig.cookieSecure),
        this.cookieConfig.cookieSameSite
      )
    );
  }

  private sanitizeAuthResult(result: AuthResponse): Omit<AuthResponse, 'refreshToken'> {
    const { refreshToken: _omitted, ...publicResult } = result;
    return publicResult;
  }

  private getClientMetadata(req: Request): SessionClientMetadata {
    return {
      userAgent: req.get('user-agent') ?? null,
      ipAddress: req.ip ?? null,
    };
  }
}
