import { createHmac, timingSafeEqual } from "node:crypto";

import { env } from "~/env";

/**
 * Site-wide password gate (see `~/proxy.ts` and `~/app/login/page.tsx`).
 * `SITE_PASSWORD` is optional — unset, every function here is a no-op that
 * treats the site as open, so the site behaves exactly as it did before
 * this existed.
 *
 * The auth cookie never stores the password itself, just an HMAC of a fixed
 * message keyed by the password. That means changing `SITE_PASSWORD` (e.g.
 * to revoke access) automatically invalidates every previously-issued
 * cookie with no separate session store needed.
 */
export const SITE_AUTH_COOKIE = "coinsorter_site_auth";

const TOKEN_MESSAGE = "coinsorter-site-auth-v1";

export function isSiteAuthConfigured(): boolean {
  return !!env.SITE_PASSWORD;
}

export function verifySitePassword(password: string): boolean {
  const expected = env.SITE_PASSWORD;
  if (!expected) return true;
  return password === expected;
}

export function issueSiteAuthToken(): string | null {
  const password = env.SITE_PASSWORD;
  if (!password) return null;
  return createHmac("sha256", password).update(TOKEN_MESSAGE).digest("hex");
}

export function isValidSiteAuthToken(token: string | null | undefined): boolean {
  const expected = issueSiteAuthToken();
  if (!expected) return true;
  if (!token) return false;

  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
