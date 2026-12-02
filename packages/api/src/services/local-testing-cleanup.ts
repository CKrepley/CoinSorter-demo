import { inArray } from "drizzle-orm";

import { db } from "@coinsorter/db/client";
import {
  DirectDistribution,
  DistributionHistory,
  LocalTestingCategoryGoalOverride,
  SweepHistory,
  TransferHistory,
} from "@coinsorter/db/schema";

import { deleteDirectDistribution } from "./direct-distribution";
import { deleteDistribution } from "./distribution";

/** Rows in this state never touched real YNAB — "applied"/"failed"/
 * "reverse_failed" only ever happen from a REAL write, which is impossible
 * while Local Testing is on, so this set can never include a real-money
 * record. */
const LOCAL_ONLY_STATUSES = ["previewed", "reversed"] as const;

/**
 * Turning the "Local Testing" firewall off means every simulated
 * distribute/sweep/transfer/goal-target action it ever produced must stop
 * being able to conflict with live YNAB data going forward. None of these rows are real money
 * moved (that's the whole point of the firewall), so "reversing" them is
 * purely local bookkeeping: hard-delete every previewed/reversed row in
 * each write-path table, the same as the existing testing-only Delete
 * button would do one row at a time, plus clear every simulated goal
 * override outright (rather than leaving it dormant). Called from
 * `setLocalTestingEnabled` whenever the toggle flips to off.
 */
export async function reverseAndDeleteLocalTestingData() {
  const [distributions, directDistributions] = await Promise.all([
    db.query.DistributionHistory.findMany({
      where: inArray(DistributionHistory.status, LOCAL_ONLY_STATUSES),
    }),
    db.query.DirectDistribution.findMany({
      where: inArray(DirectDistribution.status, LOCAL_ONLY_STATUSES),
    }),
  ]);

  // Sequential, not parallel — reuses the same per-row delete path the
  // Distribution Log's own Delete button uses, including its
  // `PaycheckRuleMatch` status reset side effect.
  for (const row of distributions) {
    await deleteDistribution(row.id);
  }
  for (const row of directDistributions) {
    await deleteDirectDistribution(row.id);
  }

  await db.delete(TransferHistory).where(inArray(TransferHistory.status, LOCAL_ONLY_STATUSES));
  await db.delete(SweepHistory).where(inArray(SweepHistory.status, LOCAL_ONLY_STATUSES));
  await db.delete(LocalTestingCategoryGoalOverride);
}
