export const REFRESH_COOKIE_NAME = 'ep_refresh_token';
export const REFRESH_COOKIE_PATH = '/api/auth';

export type CookieSameSite = 'lax' | 'strict' | 'none';

export interface RefreshCookieOptions {
  maxAgeSeconds: number;
  secure: boolean;
  sameSite?: CookieSameSite;
}

function formatSameSite(sameSite: CookieSameSite = 'lax'): 'Lax' | 'Strict' | 'None' {
  if (sameSite === 'none') return 'None';
  if (sameSite === 'strict') return 'Strict';
  return 'Lax';
}

function serializeCookieParts(
  valuePair: string,
  maxAgeSeconds: number,
  secure: boolean,
  sameSite: CookieSameSite = 'lax',
  extraParts: string[] = []
): string {
  const effectiveSameSite = formatSameSite(sameSite);
  const mustBeSecure = secure || effectiveSameSite === 'None';
  const parts = [
    valuePair,
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
    ...extraParts,
    `Path=${REFRESH_COOKIE_PATH}`,
    'HttpOnly',
    `SameSite=${effectiveSameSite}`,
  ];
  if (mustBeSecure) {
    parts.push('Secure');
  }
  return parts.join('; ');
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
  return serializeCookieParts(
    `${REFRESH_COOKIE_NAME}=${encodeURIComponent(token)}`,
    options.maxAgeSeconds,
    options.secure,
    options.sameSite ?? 'lax'
  );
}

export function buildClearRefreshCookieHeader(
  secure: boolean,
  sameSite: CookieSameSite = 'lax'
): string {
  return serializeCookieParts(
    `${REFRESH_COOKIE_NAME}=`,
    0,
    secure,
    sameSite,
    ['Expires=Thu, 01 Jan 1970 00:00:00 GMT']
  );
}
