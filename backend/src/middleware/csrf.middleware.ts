import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ForbiddenError } from '../domain/errors';

/**
 * Prevents browsers and intermediate caches from storing auth tokens or protected responses
 * so browser Back navigation cannot resurface stale protected payloads after logout.
 */
export const noStoreHeaders: RequestHandler = (
  _req: Request,
  res: Response,
  next: NextFunction
): void => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
};

/**
 * Validates Origin/Referer headers on cookie-authenticated endpoints against configured
 * allowed origins and the same-origin host to defend against cross-site request forgery.
 */
export function createCsrfOriginMiddleware(allowedOrigins: string[]): RequestHandler {
  const normalizedAllowlist = new Set(
    allowedOrigins
      .map((origin) => {
        try {
          return new URL(origin.trim()).origin;
        } catch {
          return origin.trim();
        }
      })
      .filter(Boolean)
  );

  return (req: Request, _res: Response, next: NextFunction): void => {
    const requestHost = req.get('host');
    const sameOrigin = requestHost ? `${req.protocol}://${requestHost}` : null;

    const originHeader = req.get('origin');
    if (originHeader !== undefined) {
      if (!originHeader || originHeader === 'null') {
        next(new ForbiddenError('Cross-origin request rejected'));
        return;
      }
      try {
        const parsedOrigin = new URL(originHeader).origin;
        if (normalizedAllowlist.has(parsedOrigin) || (sameOrigin && parsedOrigin === sameOrigin)) {
          next();
          return;
        }
      } catch {
        // Malformed Origin falls through to 403
      }
      next(new ForbiddenError('Cross-origin request rejected'));
      return;
    }

    const refererHeader = req.get('referer');
    if (refererHeader !== undefined) {
      try {
        const parsedRefererOrigin = new URL(refererHeader).origin;
        if (
          normalizedAllowlist.has(parsedRefererOrigin) ||
          (sameOrigin && parsedRefererOrigin === sameOrigin)
        ) {
          next();
          return;
        }
      } catch {
        // Malformed Referer falls through to 403
      }
      next(new ForbiddenError('Invalid request referer'));
      return;
    }

    next();
  };
}
