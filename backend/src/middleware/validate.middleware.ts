import type { NextFunction, Request, Response } from 'express';
import type { ZodType, ZodTypeDef } from 'zod';
import { ValidationError } from '../domain/errors';

/**
 * Validates req.body against a Zod schema and replaces req.body with parsed output.
 */
export function validateBody<T>(schema: ZodType<T, ZodTypeDef, unknown>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      next(new ValidationError('Request validation failed', details));
      return;
    }

    req.body = result.data;
    next();
  };
}

/**
 * Validates req.query against a Zod schema and stores parsed query in res.locals.validatedQuery.
 */
export function validateQuery<T>(schema: ZodType<T, ZodTypeDef, unknown>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      next(new ValidationError('Query parameter validation failed', details));
      return;
    }

    res.locals.validatedQuery = result.data;
    next();
  };
}
