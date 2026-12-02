import type { TRPCRouterRecord } from "@trpc/server";
import { z } from "zod/v4";

import { resolvePlanId } from "../lib/ynab-plan";
import { listAssignmentLog } from "../services/assignment-log";
import { getRollingHourUsage } from "../services/paycheck-check";
import { setCategoryGoalTargets } from "../services/set-category-goal-targets";
import { testAssignDollarToMiscellaneous } from "../services/test-assign";
import { testSetFundsPersonalGoal } from "../services/test-set-funds-personal-goal";
import { refreshYnabCacheIfDue } from "../services/ynab-auto-refresh";
import { getCachedMonthHistory, refreshMonthHistoryCache } from "../services/ynab-month-history-cache";
import { getCachedTransactions, refreshTransactionsCache } from "../services/ynab-transactions-cache";
import { publicProcedure } from "../trpc";

const testSetFundsPersonalGoalInput = z.object({
  goalType: z.enum(["TB", "TBD", "MF", "NEED", "DEBT"]).nullable(),
  goalTarget: z.number().nullable().optional(),
  goalTargetDate: z.string().nullable().optional(),
  goalCadence: z.number().nullable().optional(),
  goalCadenceFrequency: z.number().nullable().optional(),
  goalDay: z.number().nullable().optional(),
});

const setCategoryGoalTargetsInput = z.array(
  z.object({
    categoryId: z.string(),
    goalType: z.enum(["TB", "TBD", "MF", "NEED", "DEBT"]).nullable(),
    goalTargetMilliunits: z.number(),
  }),
);

export const ynabRouter = {
  /** Smoke test: proves the PAT + client wiring works end to end. */
  ping: publicProcedure.query(async ({ ctx }) => {
    const planId = await resolvePlanId(ctx.ynab);
    const plans = await ctx.ynab.listPlans();
    const plan = plans.find((p) => p.id === planId);
    return { planId, planName: plan?.name ?? null };
  }),

  /** Called once per app load (global nav); only actually hits YNAB the
   * first time in the last hour it's due — see `refreshYnabCacheIfDue`.
   * Refreshes categories + transactions together (5 calls); does NOT touch
   * month history, which is manual-only via `monthHistory.refresh` below. */
  refreshIfDue: publicProcedure.query(() => refreshYnabCacheIfDue()),

  /**
   * Rolling-hour call count against YNAB's 200/hour cap — a global counter
   * (every call site logs to `ynab_api_call_log` regardless of which button
   * or automatic trigger made it: manual refreshes, the hourly opportunistic
   * refresh, paycheck rule checks, Sweep/Transfer writes, goal
   * writes, all of it), not scoped to any one feature. Moved here from
   * `paycheck.usage` (2026-09-28) since it was never paycheck-specific —
   * just the first place that needed it.
   */
  usage: publicProcedure.query(async () => {
    const count = await getRollingHourUsage();
    return { count, limit: 200 };
  }),

  transactions: {
    /**
     * Cached accounts + full transaction history — reads our own DB only,
     * NEVER calls YNAB. Returns null until the first refresh. See `refresh`
     * below and HANDOFF.md's rate-limit note.
     */
    list: publicProcedure.query(() => getCachedTransactions()),

    /** Explicit user action — the manual "Refresh" button always calls YNAB.
     * See `refreshIfDue` above for the hourly opportunistic trigger instead. */
    refresh: publicProcedure.mutation(() => refreshTransactionsCache()),

    /**
     * Every Distribution/Direct Distribution/Transfer/Sweep entry this app
     * has ever logged, flattened into one feed — the "assignment log" half
     * of the Transactions page's union view. Reads our own DB only, NEVER
     * calls YNAB. See `listAssignmentLog`.
     */
    assignmentLog: publicProcedure.query(() => listAssignmentLog()),
  },

  /** Small rolling window (see `AppSettings.monthHistoryMonthsBack`, editable
   * in the Settings menu) of past months' per-category budgeted/activity/
   * balance, not counting the current month — a first experiment in
   * historical category metrics. Manual-only: triggered independently of
   * `refreshIfDue` above, and needed far less often. */
  monthHistory: {
    list: publicProcedure.query(() => getCachedMonthHistory()),
    refresh: publicProcedure.mutation(() => refreshMonthHistoryCache()),
  },

  /**
   * REAL WRITE to the live YNAB budget — see doc comment on
   * `testAssignDollarToMiscellaneous`. Only called from the /test page's
   * dedicated button, as an explicit, user-confirmed action.
   */
  testAssignDollarToMiscellaneous: publicProcedure.mutation(() =>
    testAssignDollarToMiscellaneous(),
  ),

  /**
   * REAL WRITE to the live YNAB budget — see doc comment on
   * `testSetFundsPersonalGoal`. Only called from the /test page's dedicated
   * form, as an explicit, user-confirmed action.
   */
  testSetFundsPersonalGoal: publicProcedure
    .input(testSetFundsPersonalGoalInput)
    .mutation(({ input }) => testSetFundsPersonalGoal(input)),

  /**
   * REAL WRITE to the live YNAB budget — see doc comment on
   * `setCategoryGoalTargets`. Only called from the Budget page's Budget
   * Targets "Save" button, as an explicit, user-confirmed action.
   */
  setCategoryGoalTargets: publicProcedure
    .input(setCategoryGoalTargetsInput)
    .mutation(({ input }) => setCategoryGoalTargets(input)),
} satisfies TRPCRouterRecord;
