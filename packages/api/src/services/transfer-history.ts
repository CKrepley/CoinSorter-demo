import { eq } from "drizzle-orm";

import type { TransferSplit } from "@coinsorter/db/schema";
import { db } from "@coinsorter/db/client";
import { TransferHistory, YnabApiCallLog } from "@coinsorter/db/schema";
import { createYnabClient } from "@coinsorter/ynab-client";

import { applySplitsSequentially } from "../lib/apply-splits-sequentially";
import { isLocalTestingEnabled } from "../lib/local-testing";
import { resolvePlanId } from "../lib/ynab-plan";

function ynabApiCallLogger(triggeredBy: "manual" | "automatic") {
  return async (endpoint: string) => {
    await db.insert(YnabApiCallLog).values({ endpoint, triggeredBy });
  };
}

export interface LogTransferInput {
  transferRuleId: string | null;
  ruleNameSnapshot: string;
  scalarPercent: number;
  splits: TransferSplit[];
  totalMilliunits: number;
  /** "automatic" when called from the scheduled cron run
   * (`services/scheduled-money-moves.ts`) instead of the Distribution
   * page's "Manually Trigger" button — tags the resulting `YnabApiCallLog`
   * rows accordingly for rate-limit-usage transparency, same convention as
   * `runPaycheckCheck`'s own `triggeredBy`. Defaults to "manual" so the
   * existing tRPC mutation caller is unaffected; never persisted onto the
   * `TransferHistory` row itself (see the destructure below), which has no
   * such column. */
  triggeredBy?: "manual" | "automatic";
}

/**
 * Logs a Funds Day Transfer move — splits are computed by the caller (live
 * goals × the move's own scalar, either client-side for a manual trigger or
 * server-side for the scheduled cron run — see `computeTransferSplits` in
 * transfer-section.tsx and its port in `scheduled-money-moves.ts`). Diverts
 * through the "Local Testing" firewall: previewed-only (no YNAB call) when
 * on; when off, also performs two real `applyCategoryBudgetDelta` PATCHes
 * per split (decrement Funds, increment Spending), sequentially, stopping
 * at the first failure. If the *second* leg of a split fails after the
 * first succeeded, makes one best-effort compensating write to restore the
 * Funds category before surfacing the error — a two-leg move should never
 * leave money silently missing from both sides.
 */
export async function logTransfer(input: LogTransferInput) {
  const { triggeredBy = "manual", ...historyFields } = input;
  const localTesting = await isLocalTestingEnabled();
  const baseSplits = historyFields.splits.map((s) => ({ ...s, applied: false, appliedError: null }));

  if (localTesting) {
    const [row] = await db
      .insert(TransferHistory)
      .values({ ...historyFields, splits: baseSplits, status: "previewed" })
      .returning();
    if (!row) throw new Error("Failed to create transfer_history row");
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
    .insert(TransferHistory)
    .values({ ...historyFields, splits: baseSplits, status: "applying", ynabMonth: month.month })
    .returning();
  if (!row) throw new Error("Failed to create transfer_history row");

  const workingSplits: TransferSplit[] = row.splits.map((s) => ({ ...s }));

  const result = await applySplitsSequentially(workingSplits, async (split, index) => {
    await ynab.applyCategoryBudgetDelta(planId, month.month, split.fundsCategoryId, -split.amountMilliunits);
    try {
      await ynab.applyCategoryBudgetDelta(planId, month.month, split.spendingCategoryId, split.amountMilliunits);
    } catch (err) {
      // Best-effort compensate: restore the Funds side we just decremented.
      await ynab
        .applyCategoryBudgetDelta(planId, month.month, split.fundsCategoryId, split.amountMilliunits)
        .catch(() => undefined);
      throw err;
    }
    workingSplits[index] = { ...split, applied: true };
  });

  if (result.failedAt != null) {
    const failing = workingSplits[result.failedAt];
    if (failing) workingSplits[result.failedAt] = { ...failing, appliedError: result.error };
  }

  await db
    .update(TransferHistory)
    .set(
      result.failedAt == null
        ? { splits: workingSplits, status: "applied", appliedAt: new Date() }
        : { splits: workingSplits, status: "failed", failureReason: result.error },
    )
    .where(eq(TransferHistory.id, row.id));

  return row;
}

/**
 * Undoes a Transfer move from the log. A "previewed" entry is a local-only
 * correction, same as always. An "applied"/"failed" entry gets its
 * actually-applied splits' real writes reversed for real (swap the same two
 * legs), and a partial failure there lands on "reverse_failed" rather than
 * being silently marked "reversed".
 */
export async function reverseTransfer(id: string) {
  const row = await db.query.TransferHistory.findFirst({ where: eq(TransferHistory.id, id) });
  if (!row) throw new Error("Transfer history not found");

  if (row.status === "previewed") {
    return db
      .update(TransferHistory)
      .set({ status: "reversed", reversedAt: new Date() })
      .where(eq(TransferHistory.id, row.id))
      .returning();
  }

  if (!["applied", "failed", "applying"].includes(row.status)) {
    throw new Error(`Can't reverse a transfer with status "${row.status}".`);
  }
  const ynabMonth = row.ynabMonth;
  if (!ynabMonth) {
    throw new Error("Transfer has no recorded YNAB month to reverse against.");
  }

  const ynabPat = process.env.YNAB_PAT;
  if (!ynabPat) throw new Error("Missing YNAB_PAT environment variable");

  const ynab = createYnabClient({ personalAccessToken: ynabPat, allowWrites: true, onCall: ynabApiCallLogger("manual") });
  const planId = await resolvePlanId(ynab);

  const workingSplits: TransferSplit[] = row.splits.map((s) => ({ ...s }));
  const appliedWithIndex = row.splits
    .map((split, index) => ({ split, index }))
    .filter((x) => x.split.applied);

  const result = await applySplitsSequentially(appliedWithIndex, async ({ split, index }) => {
    await ynab.applyCategoryBudgetDelta(planId, ynabMonth, split.spendingCategoryId, -split.amountMilliunits);
    try {
      await ynab.applyCategoryBudgetDelta(planId, ynabMonth, split.fundsCategoryId, split.amountMilliunits);
    } catch (err) {
      await ynab
        .applyCategoryBudgetDelta(planId, ynabMonth, split.spendingCategoryId, split.amountMilliunits)
        .catch(() => undefined);
      throw err;
    }
    workingSplits[index] = { ...split, applied: false };
  });

  if (result.failedAt != null) {
    const failing = appliedWithIndex[result.failedAt];
    if (failing) {
      workingSplits[failing.index] = { ...failing.split, appliedError: result.error };
    }
  }

  return db
    .update(TransferHistory)
    .set(
      result.failedAt == null
        ? { splits: workingSplits, status: "reversed", reversedAt: new Date() }
        : { splits: workingSplits, status: "reverse_failed", failureReason: result.error },
    )
    .where(eq(TransferHistory.id, row.id))
    .returning();
}
