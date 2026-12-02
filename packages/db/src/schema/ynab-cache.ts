import { pgTable } from "drizzle-orm/pg-core";

/**
 * Snapshot shape mirrors `@coinsorter/ynab-client`'s `CategoryGroup`, but is
 * redeclared here (not imported) so `@coinsorter/db` stays free of a
 * dependency on the YNAB client package — same rationale as `DatePattern`
 * living locally in paycheck-rules.ts.
 */
export interface CachedCategory {
  id: string;
  categoryGroupId: string;
  categoryGroupName: string;
  name: string;
  hidden: boolean;
  originalCategoryGroupId: string | null;
  note: string | null;
  budgeted: number;
  activity: number;
  balance: number;
  goalType: "TB" | "TBD" | "MF" | "NEED" | "DEBT" | null;
  goalNeedsWholeAmount: boolean | null;
  goalDay: number | null;
  goalCadence: number | null;
  goalCadenceFrequency: number | null;
  goalCreationMonth: string | null;
  goalTarget: number | null;
  goalTargetMonth: string | null;
  goalPercentageComplete: number | null;
  goalMonthsToBudget: number | null;
  goalUnderFunded: number | null;
  goalOverallFunded: number | null;
  goalOverallLeft: number | null;
}

export interface CachedCategoryGroup {
  id: string;
  name: string;
  hidden: boolean;
  internal: boolean;
  categories: CachedCategory[];
}

/**
 * Singleton cache of YNAB's category groups + Ready-to-Assign, refreshed
 * only on explicit user action (never on page load). YNAB's rate limit is
 * 200 calls/hour and a ban is expensive (an hour locked out), so every page
 * that shows category data (distribute, pie chart, stats) reads this table
 * instead of calling YNAB directly — see `services/ynab-cache.ts`.
 */
export const YnabCategoryCache = pgTable("ynab_category_cache", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  categoryGroups: t.jsonb().$type<CachedCategoryGroup[]>().notNull(),
  toBeBudgeted: t.bigint({ mode: "number" }).notNull(),
  fetchedAt: t.timestamp().notNull(),
}));

/** One month's per-category budgeted/activity/balance — distinct from
 * `CachedCategory` above (that one is always the *current* month; this is
 * whichever month it was fetched for). */
export interface CachedMonthCategories {
  month: string;
  toBeBudgeted: number;
  budgeted: number;
  activity: number;
  income: number;
  categories: CachedCategory[];
}

/**
 * Singleton cache of a small rolling window of past months' category data
 * (see `MONTHS_TO_FETCH` in `services/ynab-month-history-cache.ts`) — a
 * first experiment in per-category historical metrics (e.g. average
 * spend/balance), not a full history browser. Same cache-only/explicit-
 * refresh rationale as `YnabCategoryCache`.
 */
export const YnabCategoryMonthHistoryCache = pgTable("ynab_category_month_history_cache", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  months: t.jsonb().$type<CachedMonthCategories[]>().notNull(),
  fetchedAt: t.timestamp().notNull(),
}));
