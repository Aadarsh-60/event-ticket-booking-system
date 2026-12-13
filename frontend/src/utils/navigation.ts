import type { UserRole } from '../types';

export interface RedirectOriginLocation {
  pathname?: string;
  search?: string;
}

/**
 * Resolves a safe internal post-authentication redirect path while preventing open redirects
 * and enforcing role boundaries against non-admin access to admin routes.
 */
export function getSafeRedirectPath(
  search: string,
  role?: UserRole,
  stateFrom?: RedirectOriginLocation
): string {
  const params = new URLSearchParams(search);
  const eventId = params.get('event');
  if (eventId) {
    return `/dashboard?event=${encodeURIComponent(eventId)}`;
  }

  const rawRedirect =
    params.get('redirect') ??
    (stateFrom?.pathname ? `${stateFrom.pathname}${stateFrom.search ?? ''}` : null);

  if (
    rawRedirect &&
    rawRedirect.startsWith('/') &&
    !rawRedirect.startsWith('//') &&
    !rawRedirect.startsWith('/login') &&
    !rawRedirect.startsWith('/register')
  ) {
    if (rawRedirect.startsWith('/admin') && role !== 'admin') {
      return '/dashboard';
    }
    return rawRedirect;
  }

  return role === 'admin' ? '/admin' : '/dashboard';
}

