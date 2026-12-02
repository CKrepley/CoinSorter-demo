import type { TRPCRouterRecord } from "@trpc/server";
import { TRPCError } from "@trpc/server";

import { getAuthorizationUrl, SchwabReauthRequiredError } from "@coinsorter/schwab-client";

import { isDemoMode } from "../lib/demo-mode";
import { getCachedPortfolio, refreshPortfolio } from "../services/schwab-portfolio";
import { getSchwabCredentials, getStoredTokens } from "../services/schwab-tokens";
import { publicProcedure } from "../trpc";

export const investmentsRouter = {
  /**
   * Drives the whole page's setup/connect state machine — deliberately never
   * throws, so the page always has something coherent to render even before
   * SCHWAB_CLIENT_ID etc. are set (see HANDOFF.md: no credentials yet).
   */
  status: publicProcedure.query(async () => {
    if (isDemoMode()) {
      // Pretend Schwab is connected; no authorize URL so no Connect/Reconnect CTA.
      return {
        configured: true,
        connected: true,
        refreshTokenExpiresAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
        authorizeUrl: null as string | null,
      };
    }
    const credentials = getSchwabCredentials();
    const stored = await getStoredTokens();
    const connected = stored != null && stored.refreshTokenExpiresAt.getTime() > Date.now();

    return {
      configured: credentials != null,
      connected,
      refreshTokenExpiresAt: stored?.refreshTokenExpiresAt ?? null,
      authorizeUrl: credentials
        ? getAuthorizationUrl({ clientId: credentials.clientId, redirectUri: credentials.redirectUri })
        : null,
    };
  }),

  /** Cached snapshot only — never calls Schwab. Null until the user refreshes at least once. */
  portfolio: publicProcedure.query(async () => {
    return getCachedPortfolio();
  }),

  refresh: publicProcedure.mutation(async () => {
    try {
      return await refreshPortfolio();
    } catch (err) {
      if (err instanceof SchwabReauthRequiredError) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: err.message });
      }
      throw err;
    }
  }),
} satisfies TRPCRouterRecord;
