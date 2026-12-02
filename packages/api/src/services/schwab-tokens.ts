import { eq } from "drizzle-orm";

import { db } from "@coinsorter/db/client";
import { SchwabTokens as SchwabTokensTable } from "@coinsorter/db/schema";
import type { SchwabTokens } from "@coinsorter/schwab-client";
import { exchangeAuthorizationCode, refreshAccessToken, SchwabReauthRequiredError } from "@coinsorter/schwab-client";

import { isDemoMode } from "../lib/demo-mode";

/** Refresh this many ms before actual expiry, so a slow request never races an already-expired token. */
const REFRESH_BUFFER_MS = 60_000;

export interface SchwabCredentials {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

/** Reads env directly (not `apps/web`'s typed `env.ts`) — same convention as `process.env.YNAB_PAT` elsewhere in this package. All three are optional until the user's Schwab API access is approved (see HANDOFF.md). */
export function getSchwabCredentials(): SchwabCredentials | null {
  const clientId = process.env.SCHWAB_CLIENT_ID;
  const clientSecret = process.env.SCHWAB_CLIENT_SECRET;
  const redirectUri = process.env.SCHWAB_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) return null;
  return { clientId, clientSecret, redirectUri };
}

export async function getStoredTokens() {
  return db.query.SchwabTokens.findFirst();
}

async function saveTokens(tokens: SchwabTokens): Promise<void> {
  const existing = await db.query.SchwabTokens.findFirst();
  if (existing) {
    await db.update(SchwabTokensTable).set(tokens).where(eq(SchwabTokensTable.id, existing.id));
  } else {
    await db.insert(SchwabTokensTable).values(tokens);
  }
}

/**
 * Step 3 of the OAuth flow (see `@coinsorter/schwab-client` header comment):
 * trades the authorization code Schwab appended to the callback redirect for
 * the first token pair and persists it. Called once by the
 * `/api/schwab/callback` route handler, outside tRPC — same "exposed for a
 * route handler" pattern as `runPaycheckCheck`.
 */
export async function completeSchwabAuthorization(code: string): Promise<void> {
  if (isDemoMode()) throw new Error("Schwab OAuth is disabled in demo mode.");
  const credentials = getSchwabCredentials();
  if (!credentials) {
    throw new Error("Missing SCHWAB_CLIENT_ID / SCHWAB_CLIENT_SECRET / SCHWAB_REDIRECT_URI environment variables.");
  }
  const tokens = await exchangeAuthorizationCode({ ...credentials, code });
  await saveTokens(tokens);
}

/**
 * Returns a currently-valid access token, transparently refreshing via the
 * stored refresh token when needed. Returns null if the user has never
 * connected (no stored tokens yet) — never calls Schwab in that case.
 * Throws `SchwabReauthRequiredError` if the refresh token itself is dead, so
 * callers can surface a "reconnect" CTA instead of a raw error.
 */
export async function getValidAccessToken(): Promise<string | null> {
  if (isDemoMode()) return "demo-access-token";
  const stored = await getStoredTokens();
  if (!stored) return null;

  if (stored.accessTokenExpiresAt.getTime() - REFRESH_BUFFER_MS > Date.now()) {
    return stored.accessToken;
  }

  if (stored.refreshTokenExpiresAt.getTime() <= Date.now()) {
    throw new SchwabReauthRequiredError();
  }

  const credentials = getSchwabCredentials();
  if (!credentials) {
    // Was connected once, then the env vars got removed — surface the same
    // "reconnect" state, since re-adding the env vars is the actual fix.
    throw new SchwabReauthRequiredError();
  }

  const refreshed = await refreshAccessToken({ ...credentials, refreshToken: stored.refreshToken });
  await saveTokens(refreshed);
  return refreshed.accessToken;
}
