import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

const SAFE_REQUEST_ID = /^[a-zA-Z0-9._-]{1,64}$/;

/**
 * Assigns a safe correlation request ID to each request/response and emits
 * structured JSON access logs without credentials, tokens, or PII.
 */
export function createRequestContextMiddleware(nodeEnv: 'development' | 'test' | 'production') {
  return (req: Request, res: Response, next: NextFunction): void => {
    const incomingId = req.header('x-request-id')?.trim();
    const requestId =
      incomingId && SAFE_REQUEST_ID.test(incomingId) ? incomingId : crypto.randomUUID();

    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    if (nodeEnv === 'test') {
      next();
      return;
    }

    const startNs = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
      const safePath = (req.originalUrl || req.url).split('?')[0];
      console.log(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
          requestId,
          method: req.method,
          path: safePath,
          statusCode: res.statusCode,
          durationMs: Number(durationMs.toFixed(2)),
          ...(req.user ? { userId: req.user.sub, role: req.user.role } : {}),
        })
      );
    });

    next();
  };
}
