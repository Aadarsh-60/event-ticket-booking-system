/**
 * Base application error class carrying an HTTP status code and machine-readable code.
 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', details?: unknown) {
    super(400, 'VALIDATION_ERROR', message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super(401, 'UNAUTHORIZED', message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to perform this action') {
    super(403, 'FORBIDDEN', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(404, 'NOT_FOUND', message);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict', details?: unknown) {
    super(409, 'CONFLICT', message, details);
  }
}

export class TooManyRequestsError extends AppError {
  public readonly retryAfterSeconds?: number;

  constructor(message = 'Too many requests. Please try again later.', retryAfterSeconds?: number) {
    super(429, 'RATE_LIMIT_EXCEEDED', message);
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * Formats Error and AggregateError (e.g. pg dual-stack connection failures) into a readable string.
 */
export function formatErrorMessage(err: unknown): string {
  if (err && typeof err === 'object' && 'errors' in err && Array.isArray((err as { errors: unknown[] }).errors)) {
    const agg = err as { code?: string; message?: string; errors: unknown[] };
    const subMessages = agg.errors.map((sub) => formatErrorMessage(sub)).filter(Boolean);
    const header = [agg.code, agg.message].filter(Boolean).join(': ');
    const combined = [header, ...subMessages].filter(Boolean).join(' | ');
    if (combined) {
      return combined;
    }
  }
  if (err instanceof Error) {
    const code = (err as Error & { code?: string }).code;
    if (err.message) {
      return code && !err.message.includes(code) ? `${code}: ${err.message}` : err.message;
    }
    return code || err.name;
  }
  return String(err);
}
