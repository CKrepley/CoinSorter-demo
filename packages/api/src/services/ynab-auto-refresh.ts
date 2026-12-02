import { eq } from "drizzle-orm";

import { db } from "@coinsorter/db/client";
import { AppSettings } from "@coinsorter/db/schema";

import { ensureAppSettings } from "./app-settings";
import { getRollingHourUsage } from "./paycheck-check";
import { refreshCategoriesCache } from "./ynab-cache";
import { refreshTransactionsCache } from "./ynab-transactions-cache";

const AUTO_REFRESH_INTERVAL_MS = 60 * 60 * 1000;

/** Mirrors `RATE_LIMIT_SAFETY_THRESHOLD` in paycheck-check.ts — same 200/hour
 * cap, same headroom, kept as a separate constant since this file doesn't
 * import that one's private const. */
const RATE_LIMIT_SAFETY_THRESHOLD = 180;

/**
 * Hourly opportunistic refresh of the categories + transactions caches (5
 * YNAB calls total: 2 for categories, 3 for transactions) — called once per
 * app load from the global nav, same "only actually hits YNAB if due"
 * pattern as `paycheck.checkIfDue`, but on a rolling 1-hour window instead of
 * a calendar day. Deliberately does NOT touch the month-history cache — that
 * one is manual-only (`ynab.monthHistory.refresh`), triggered independently
 * from its own Settings-menu control, since it's needed far less often.
 *
 * Uses its own throttle timestamp (`AppSettings.lastYnabAutoRefreshAt`)
 * rather than either cache's own `fetchedAt` — a manual "Refresh" click
 * updates `fetchedAt` but NOT this timestamp, so this trigger still fires on
 * its own hourly cadence regardless of manual refreshes in between. Gated by
 * `AppSettings.ynabAutoRefreshEnabled` and the same rolling-hour rate-limit
 * safety margin `runPaycheckCheck` uses.
 */
export async function refreshYnabCacheIfDue(): Promise<{ refreshed: boolean }> {
  const settings = await ensureAppSettings();
  if (!settings.ynabAutoRefreshEnabled) return { refreshed: false };

  const dueAt = settings.lastYnabAutoRefreshAt
    ? settings.lastYnabAutoRefreshAt.getTime() + AUTO_REFRESH_INTERVAL_MS
    : 0;
  if (Date.now() < dueAt) return { refreshed: false };

  const usage = await getRollingHourUsage();
  if (usage >= RATE_LIMIT_SAFETY_THRESHOLD) return { refreshed: false };

  await Promise.all([
    refreshCategoriesCache("opportunistic"),
    refreshTransactionsCache("opportunistic"),
  ]);

  await db
    .update(AppSettings)
    .set({ lastYnabAutoRefreshAt: new Date() })
    .where(eq(AppSettings.id, settings.id));

  return { refreshed: true };
}
