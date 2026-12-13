import type { NextFunction, Request, Response } from 'express';
import { AppError, TooManyRequestsError } from '../domain/errors';

interface PgErrorShape {
  code?: string;
}

interface HttpBodyParserErrorShape {
  status?: number;
  type?: string;
}

function sendErrorResponse(
  req: Request,
  res: Response,
  statusCode: number,
  code: string,
  message: string,
  details?: unknown
): void {
  res.status(statusCode).json({
    error: {
      code,
      message,
      ...(req.requestId ? { requestId: req.requestId } : {}),
      ...(details !== undefined ? { details } : {}),
    },
  });
}

/**
 * Centralized error handler mapping domain errors, malformed JSON, payload limits,
 * and PostgreSQL SQLSTATE codes without leaking internal SQL or stack traces.
 */
export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    if (err instanceof TooManyRequestsError && err.retryAfterSeconds !== undefined) {
      res.setHeader('Retry-After', String(err.retryAfterSeconds));
    }
    sendErrorResponse(req, res, err.statusCode, err.code, err.message, err.details);
    return;
  }

  const parserErr = err as HttpBodyParserErrorShape;
  if (parserErr?.type === 'entity.too.large' || parserErr?.status === 413) {
    sendErrorResponse(
      req,
      res,
      413,
      'PAYLOAD_TOO_LARGE',
      'Request payload exceeds the maximum allowed size'
    );
    return;
  }

  if (err instanceof SyntaxError && parserErr?.status === 400) {
    sendErrorResponse(req, res, 400, 'VALIDATION_ERROR', 'Malformed JSON request body');
    return;
  }

  const pgErr = err as PgErrorShape;
  if (pgErr && typeof pgErr.code === 'string') {
    if (pgErr.code === '23505') {
      sendErrorResponse(req, res, 409, 'CONFLICT', 'Resource already exists');
      return;
    }
    if (pgErr.code === '23503') {
      sendErrorResponse(
        req,
        res,
        409,
        'CONFLICT',
        'Operation blocked by related records constraint'
      );
      return;
    }
    if (pgErr.code === '22P02' || pgErr.code === '23514') {
      sendErrorResponse(req, res, 400, 'VALIDATION_ERROR', 'Invalid data value or format');
      return;
    }
  }

  if (process.env.NODE_ENV !== 'test') {
    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'error',
        requestId: req.requestId,
        method: req.method,
        path: (req.originalUrl || req.url).split('?')[0],
        errorName: err instanceof Error ? err.name : 'UnknownError',
        errorMessage: err instanceof Error ? err.message : 'Unexpected non-Error thrown',
      })
    );
  }

  sendErrorResponse(req, res, 500, 'INTERNAL_SERVER_ERROR', 'An unexpected error occurred');
}
