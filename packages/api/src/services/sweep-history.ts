import { eq } from "drizzle-orm";

import type { SweepSplit } from "@coinsorter/db/schema";
import { db } from "@coinsorter/db/client";
import { SweepHistory, YnabApiCallLog } from "@coinsorter/db/schema";
import { createYnabClient } from "@coinsorter/ynab-client";

import { applySplitsSequentially } from "../lib/apply-splits-sequentially";
import { isLocalTestingEnabled } from "../lib/local-testing";
import { resolvePlanId } from "../lib/ynab-plan";
import { reserveTotalOf, resolveReserveTargets, withReserveAllocations } from "./sweep-reserves";

function ynabApiCallLogger(triggeredBy: "manual" | "automatic") {
  return async (endpoint: string) => {
    await db.insert(YnabApiCallLog).values({ endpoint, triggeredBy });
  };
}

type YnabClient = ReturnType<typeof createYnabClient>;

/** Every YNAB budgeted-amount change one split makes: Spending down by the swept amount, Savings up by its share, each Reserves category up by its cut. Old entries have no Reserves cut, so theirs is the original two legs. */
function splitLegs(split: SweepSplit): { categoryId: string; delta: number }[] {
  const legs = [
    { categoryId: split.spendingCategoryId, delta: -split.amountMilliunits },
    { categoryId: split.savingsCategoryId, delta: split.amountMilliunits - reserveTotalOf(split) },
    ...(split.reserveAllocations ?? []).map((a) => ({ categoryId: a.categoryId, delta: a.amountMilliunits })),
  ];
  return legs.filter((leg) => leg.delta !== 0);
}

/**
 * Applies legs one at a time. If any leg fails, the legs already applied are
 * undone (best effort) before rethrowing, so a split is all-or-nothing — the
 * same guarantee the original two-leg version gave, extended to however many
 * legs a split has.
 */
async function applyLegs(
  ynab: YnabClient,
  planId: string,
  month: string,
  legs: { categoryId: string; delta: number }[],
) {
  const applied: typeof legs = [];
  for (const leg of legs) {
    try {
      await ynab.applyCategoryBudgetDelta(planId, month, leg.categoryId, leg.delta);
      applied.push(leg);
    } catch (err) {
      for (const done of applied.reverse()) {
        await ynab.applyCategoryBudgetDelta(planId, month, done.categoryId, -done.delta).catch(() => undefined);
      }
      throw err;
    }
  }
}

export interface LogSweepInput {
  splits: SweepSplit[];
  totalMilliunits: number;
  /** "automatic" when called from the scheduled cron run
   * (`services/scheduled-money-moves.ts`) instead of the Distribution
   * page's "Manually Trigger" button — see `LogTransferInput`'s identical
   * field for the full rationale. Defaults to "manual"; never persisted
   * onto the `SweepHistory` row itself. */
  triggeredBy?: "manual" | "automatic";
}

/**
 * Logs a Sweep Budgets preview — splits are computed by the caller (live
 * balance vs. goal, either client-side for a manual trigger or server-side
 * for the scheduled cron run). Mirrors `logTransfer` in transfer-history.ts
 * exactly, just for the Spending→Savings leg pair instead of Funds→Spending.
 */
export async function logSweep(input: LogSweepInput) {
  const { triggeredBy = "manual", ...historyFields } = input;
  const localTesting = await isLocalTestingEnabled();
  // The Reserves cut is decided here, server-side, so the manual button and the
  // scheduled run behave identically and a client can't dictate the amounts.
  // Throws (before anything is logged or written) if the targets can't be found.
  const splitsWithReserves = withReserveAllocations(historyFields.splits, await resolveReserveTargets());
  const baseSplits = splitsWithReserves.map((s) => ({ ...s, applied: false, appliedError: null }));

  if (localTesting) {
    const [row] = await db
      .insert(SweepHistory)
      .values({ ...historyFields, splits: baseSplits, status: "previewed" })
      .returning();
    if (!row) throw new Error("Failed to create sweep_history row");
    return row;
  }

  const ynabPat = process.env.YNAB_PAT;
  if (!ynabPat) throw new Error("Missing YNAB_PAT environment variable");

  const ynab = createYnabClient({
    personalAccessToken: ynabPat,
    allowWrites: true,
    onCall: ynabApiCallLogger(triggeredBy),
  });
  const planId = await resolvePlanId(ynab);
  const month = await ynab.getMonth(planId, "current");

  const [row] = await db
    .insert(SweepHistory)
    .values({ ...historyFields, splits: baseSplits, status: "applying", ynabMonth: month.month })
    .returning();
  if (!row) throw new Error("Failed to create sweep_history row");

  const workingSplits: SweepSplit[] = row.splits.map((s) => ({ ...s }));

  const result = await applySplitsSequentially(workingSplits, async (split, index) => {
    await applyLegs(ynab, planId, month.month, splitLegs(split));
    workingSplits[index] = { ...split, applied: true };
  });

  if (result.failedAt != null) {
    const failing = workingSplits[result.failedAt];
    if (failing) workingSplits[result.failedAt] = { ...failing, appliedError: result.error };
  }

  await db
    .update(SweepHistory)
    .set(
      result.failedAt == null
        ? { splits: workingSplits, status: "applied", appliedAt: new Date() }
        : { splits: workingSplits, status: "failed", failureReason: result.error },
    )
    .where(eq(SweepHistory.id, row.id));

  return row;
}

/**
 * Undoes a Sweep from the log. Mirrors `reverseTransfer` in
 * transfer-history.ts: "previewed" is a local-only correction; "applied"/
 * "failed" gets its actually-applied splits' real writes reversed for real,
 * landing on "reverse_failed" (not silently "reversed") on partial failure.
 */
export async function reverseSweep(id: string) {
  const row = await db.query.SweepHistory.findFirst({ where: eq(SweepHistory.id, id) });
  if (!row) throw new Error("Sweep history not found");

  if (row.status === "previewed") {
    return db
      .update(SweepHistory)
      .set({ status: "reversed", reversedAt: new Date() })
      .where(eq(SweepHistory.id, row.id))
      .returning();
  }

  if (!["applied", "failed", "applying"].includes(row.status)) {
    throw new Error(`Can't reverse a sweep with status "${row.status}".`);
  }
  const ynabMonth = row.ynabMonth;
  if (!ynabMonth) {
    throw new Error("Sweep has no recorded YNAB month to reverse against.");
  }

  const ynabPat = process.env.YNAB_PAT;
  if (!ynabPat) throw new Error("Missing YNAB_PAT environment variable");

  const ynab = createYnabClient({ personalAccessToken: ynabPat, allowWrites: true, onCall: ynabApiCallLogger("manual") });
  const planId = await resolvePlanId(ynab);

  const workingSplits: SweepSplit[] = row.splits.map((s) => ({ ...s }));
  const appliedWithIndex = row.splits
    .map((split, index) => ({ split, index }))
    .filter((x) => x.split.applied);

  const result = await applySplitsSequentially(appliedWithIndex, async ({ split, index }) => {
    // Exactly the opposite of what was applied (read back from the stored
    // split, so an entry logged before the Reserves cut reverses its original
    // two legs and one logged after reverses all of its legs).
    const opposite = splitLegs(split)
      .map((leg) => ({ ...leg, delta: -leg.delta }))
      .reverse();
    await applyLegs(ynab, planId, ynabMonth, opposite);
    workingSplits[index] = { ...split, applied: false };
  });

  if (result.failedAt != null) {
    const failing = appliedWithIndex[result.failedAt];
    if (failing) {
      workingSplits[failing.index] = { ...failing.split, appliedError: result.error };
    }
  }

  return db
    .update(SweepHistory)
    .set(
      result.failedAt == null
        ? { splits: workingSplits, status: "reversed", reversedAt: new Date() }
        : { splits: workingSplits, status: "reverse_failed", failureReason: result.error },
    )
    .where(eq(SweepHistory.id, row.id))
    .returning();
}
