export const REFRESH_COOKIE_NAME = 'ep_refresh_token';
export const REFRESH_COOKIE_PATH = '/api/auth';

export interface RefreshCookieOptions {
  maxAgeSeconds: number;
  secure: boolean;
}

/**
 * Safely parses an HTTP Cookie request header without throwing on malformed encoding.
 */
export function parseCookieHeader(cookieHeader?: string): Record<string, string> {
  const parsed: Record<string, string> = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') {
    return parsed;
  }

  for (const segment of cookieHeader.split(';')) {
    const eqIndex = segment.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const name = segment.slice(0, eqIndex).trim();
    const rawValue = segment.slice(eqIndex + 1).trim();
    if (!name) {
      continue;
    }
    try {
      parsed[name] = decodeURIComponent(rawValue);
    } catch {
      parsed[name] = rawValue;
    }
  }

  return parsed;
}

export function buildRefreshCookieHeader(
  token: string,
  options: RefreshCookieOptions
): string {
  const parts = [
    `${REFRESH_COOKIE_NAME}=${encodeURIComponent(token)}`,
    `Max-Age=${Math.max(0, Math.floor(options.maxAgeSeconds))}`,
    `Path=${REFRESH_COOKIE_PATH}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (options.secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildClearRefreshCookieHeader(secure: boolean): string {
  const parts = [
    `${REFRESH_COOKIE_NAME}=`,
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    `Path=${REFRESH_COOKIE_PATH}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}
