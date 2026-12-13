import type { NextFunction, Request, Response } from 'express';
import { z, type ZodType, type ZodTypeDef } from 'zod';
import { ValidationError } from '../domain/errors';

const UNSAFE_HTML_OR_CTRL = /[<>]|[\u0000-\u001F\u007F]/;

/**
 * Validates plain-text strings against angle brackets and control characters
 * to reduce stored XSS risk while keeping punctuation intact.
 */
export function safeTextString(fieldName: string, minLen: number, maxLen: number) {
  return z
    .string({ required_error: `${fieldName} is required` })
    .trim()
    .min(minLen, `${fieldName} must be at least ${minLen} characters`)
    .max(maxLen, `${fieldName} must not exceed ${maxLen} characters`)
    .refine((val) => !UNSAFE_HTML_OR_CTRL.test(val), {
      message: `${fieldName} contains disallowed characters`,
    });
}

/**
 * Validates strong password complexity and stays within bcrypt's 72-byte limit.
 */
export const strongPasswordSchema = z
  .string({ required_error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must not exceed 72 characters')
  .refine((val) => val.trim().length > 0, {
    message: 'Password cannot be whitespace only',
  })
  .refine((val) => Buffer.byteLength(val, 'utf8') <= 72, {
    message: 'Password must not exceed 72 bytes',
  })
  .refine((val) => /[a-z]/.test(val) && /[A-Z]/.test(val) && /\d/.test(val), {
    message: 'Password must contain uppercase, lowercase, and numeric characters',
  });

export const resourceIdParamsSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1, 'Resource ID is required')
    .max(100, 'Resource ID is too long')
    .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid resource ID format'),
});

export function optionalIntQuery(minVal: number, maxVal: number, fieldName: string) {
  return z.preprocess(
    (val) => (val === '' || val === undefined ? undefined : Number(val)),
    z
      .number()
      .int(`${fieldName} must be an integer`)
      .min(minVal, `${fieldName} must be at least ${minVal}`)
      .max(maxVal, `${fieldName} cannot exceed ${maxVal}`)
      .optional()
  );
}

export const paginationQuerySchema = z.object({
  page: optionalIntQuery(1, 10000, 'page'),
  limit: optionalIntQuery(1, 100, 'limit'),
});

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

/**
 * Validates route parameters (e.g., :id) against a Zod schema.
 */
export function validateParams<T>(schema: ZodType<T, ZodTypeDef, unknown>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      next(new ValidationError('Invalid route parameters', details));
      return;
    }

    next();
  };
}
