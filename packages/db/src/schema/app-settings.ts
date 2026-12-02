import { pgTable } from "drizzle-orm/pg-core";

/**
 * Singleton, site-wide app settings row (single-user app, exactly one row).
 * `localTestingEnabled` is the "Local Testing" firewall (Settings menu
 * toggle): when true, every real-YNAB-write code path must divert into a
 * local-only simulation instead of calling YNAB — see
 * `packages/api/src/lib/local-testing.ts` and the schema-file comment on
 * `LocalTestingCategoryGoalOverride` below for how goal writes do this.
 * Deliberately does NOT gate the `/test` page's write buttons
 * (`testAssignDollarToMiscellaneous`, `testSetFundsPersonalGoal`) — those
 * are their own narrowly-scoped, always-real proof-of-life writes, exempt
 * from this toggle by explicit user decision.
 */
export const AppSettings = pgTable("app_settings", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  localTestingEnabled: t.boolean().notNull().default(false),
  // The Budget page's "Overage Multiplier" (`GoalBarChart`'s committed
  // value, also editable from the Funds⇄Spending wiring diagram's own
  // "Funds Multiplier" field) — used to be localStorage-only ("same
  // localStorage, not the backend" layer), which meant it never survived a
  // different browser/device or a fresh preview deployment. Moved to the DB
  // (2026-09-16) so it actually persists like every other real setting.
  budgetOverageMultiplier: t.doublePrecision().notNull().default(1),
  // The Reserves page's Emergency section "X-Month Target" factor (defaults
  // to 6, i.e. "6-Month Target") — same "was localStorage-only, moved to the
  // DB" reasoning as `budgetOverageMultiplier` above.
  reservesMonthsFactor: t.integer().notNull().default(6),
  // Hourly opportunistic YNAB refresh (Settings menu): when true,
  // `refreshYnabCacheIfDue` (services/ynab-auto-refresh.ts) — called once per
  // app load, same "global nav" trigger as `paycheck.checkIfDue` —
  // auto-refreshes the categories + transactions caches (5 YNAB calls: 2 +
  // 3) at most once per rolling hour, so the numbers are never far stale
  // without a manual "Refresh" click. Deliberately does NOT cover the
  // month-history cache — that one's manual-only, triggered independently
  // (see `monthHistoryMonthsBack` below) since it's needed far less often.
  // `lastYnabAutoRefreshAt` is the throttle timestamp for this trigger only
  // (a manual "Refresh" click does NOT push it back, unlike the categories
  // cache's own `fetchedAt` — so an hourly auto-refresh can still fire soon
  // after a manual one if the hour's actually up). The manual "Refresh"
  // button always still works regardless of this toggle.
  ynabAutoRefreshEnabled: t.boolean().notNull().default(true),
  lastYnabAutoRefreshAt: t.timestamp(),
  // How many months back the Month History cache pulls, NOT counting the
  // current month (the categories cache already reflects the current month
  // live — see `getMonth`/`getCategories` — so month-history intentionally
  // starts at the month before it; see `recentMonthStrings` in
  // ynab-month-history-cache.ts). Editable from the Settings menu; each
  // month back costs one more `GET /months/{month}` call every time Month
  // History's own "Refresh" is clicked (separate from, and independent of,
  // the hourly auto-refresh above).
  monthHistoryMonthsBack: t.integer().notNull().default(2),
  updatedAt: t
    .timestamp({ mode: "date", withTimezone: true })
    .$onUpdateFn(() => new Date()),
}));

/**
 * Holds a category's simulated goal write while "Local Testing" is on —
 * populated by `setCategoryGoalTargets` instead of actually PATCHing YNAB.
 * Layered on top of the cached category snapshot by
 * `getCachedCategories()`'s overlay (see ynab-cache.ts), same "make the
 * local numbers move" pattern already used for previewed distributions/
 * transfers/sweeps — but only while `AppSettings.localTestingEnabled` is
 * still true, so flipping the toggle back off immediately reverts every
 * page to the real cached YNAB values. **As of 2026-09-15**, flipping the
 * toggle off also hard-deletes every row in this table (see
 * `reverseAndDeleteLocalTestingData` in
 * `packages/api/src/services/local-testing-cleanup.ts`) rather than leaving
 * them dormant — so a fresh round of testing always starts from a clean
 * slate instead of resurrecting a stale simulated goal.
 */
export const LocalTestingCategoryGoalOverride = pgTable(
  "local_testing_category_goal_override",
  (t) => ({
    id: t.uuid().notNull().primaryKey().defaultRandom(),
    categoryId: t.text().notNull().unique(),
    categoryNameSnapshot: t.text().notNull(),
    goalType: t.text({ enum: ["TB", "TBD", "MF", "NEED", "DEBT"] }),
    goalTarget: t.bigint({ mode: "number" }).notNull(),
    simulatedAt: t.timestamp().defaultNow().notNull(),
  }),
);
