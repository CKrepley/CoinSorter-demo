import { eq } from "drizzle-orm";

import { db } from "@coinsorter/db/client";
import type { CachedMonthCategories } from "@coinsorter/db/schema";
import { YnabApiCallLog, YnabCategoryMonthHistoryCache } from "@coinsorter/db/schema";
import { createYnabClient } from "@coinsorter/ynab-client";

import { resolvePlanId } from "../lib/ynab-plan";

export interface MonthHistorySnapshot {
  months: CachedMonthCategories[];
  fetchedAt: Date;
}

/**
 * Reads the cached month-history snapshot — never calls YNAB. Same
 * cache-only rationale as `getCachedCategories`.
 */
export async function getCachedMonthHistory(): Promise<MonthHistorySnapshot | null> {
  const row = await db.query.YnabCategoryMonthHistoryCache.findFirst();
  if (!row) return null;
  return { months: row.months, fetchedAt: row.fetchedAt };
}

/**
 * Calls YNAB (one request to list the plan's months, then one per past month
 * — the plan's full history, current month excluded) and overwrites the
 * singleton cache row. The only code path that fetches month-history data live — deliberately
 * manual-only (its own "Refresh" button), never part of the hourly
 * opportunistic auto-refresh (`refreshYnabCacheIfDue`) — this data is needed
 * far less often than categories/transactions.
 */
export async function refreshMonthHistoryCache(): Promise<MonthHistorySnapshot> {
  const ynabPat = process.env.YNAB_PAT;
  if (!ynabPat) throw new Error("Missing YNAB_PAT environment variable");

  const ynab = createYnabClient({
    personalAccessToken: ynabPat,
    onCall: async (endpoint) => {
      await db.insert(YnabApiCallLog).values({ endpoint, triggeredBy: "manual" });
    },
  });

  const planId = await resolvePlanId(ynab);
  // Every month the plan has, minus the current one and anything later — the
  // categories cache already reflects the current month live, so re-pulling
  // it here would be a redundant call. ISO date strings compare correctly as
  // plain strings.
  const currentMonth = `${new Date().toISOString().slice(0, 7)}-01`;
  const pastMonths = (await ynab.listMonths(planId)).filter((month) => month < currentMonth);
  const months = await Promise.all(pastMonths.map((month) => ynab.getMonthCategories(planId, month)));

  const fetchedAt = new Date();
  const existing = await db.query.YnabCategoryMonthHistoryCache.findFirst();
  if (existing) {
    await db
      .update(YnabCategoryMonthHistoryCache)
      .set({ months, fetchedAt })
      .where(eq(YnabCategoryMonthHistoryCache.id, existing.id));
  } else {
    await db.insert(YnabCategoryMonthHistoryCache).values({ months, fetchedAt });
  }

  return { months, fetchedAt };
}
