import { desc } from "drizzle-orm";

import { db } from "@coinsorter/db/client";
import { SweepHistory, TransferHistory } from "@coinsorter/db/schema";

import { listDistributionLog } from "./distribution-log";

const HISTORY_LIMIT = 200;

export interface AssignmentLogEntry {
  id: string;
  kind: "distribution" | "direct_distribution" | "transfer" | "sweep";
  /** YYYY-MM-DD, derived from `createdAt` — lets this feed line up with
   * `YnabTransaction.date` for the Transactions page's date-range filter. */
  date: string;
  title: string;
  /** One-line summary of where the money went — a single split's
   * "source → destination" pair, or "N categories"/"N transfers"/"N sweeps"
   * once there's more than one. */
  detail: string;
  status: string;
  totalAmountMilliunits: number;
  createdAt: Date;
  /** Every category name touched by this entry (both sides of a Transfer/
   * Sweep pair, every destination of a Distribution/Direct Distribution) —
   * lets the Transactions page's category filter and search match against
   * assignment entries the same way it matches real transactions. */
  categoryNames: string[];
}

function toDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Every money move this app has ever logged — Distribution/Direct
 * Distribution (Ready to Assign → category) and Transfer/Sweep
 * (category → category) — flattened into one reverse-chronological feed. This is the
 * "assignment log" half of the Transactions page's union view; the other
 * half is `getCachedTransactions()`'s real YNAB transactions. Pure DB reads
 * throughout (via `listDistributionLog` and the two history tables below),
 * same as every other `getCached*`/`list*` read in this app — never calls
 * YNAB.
 */
export async function listAssignmentLog(): Promise<AssignmentLogEntry[]> {
  const [distributionEntries, transferHistory, sweepHistory] = await Promise.all([
    listDistributionLog(),
    db.query.TransferHistory.findMany({
      orderBy: desc(TransferHistory.createdAt),
      limit: HISTORY_LIMIT,
    }),
    db.query.SweepHistory.findMany({
      orderBy: desc(SweepHistory.createdAt),
      limit: HISTORY_LIMIT,
    }),
  ]);

  const fromDistribution: AssignmentLogEntry[] = distributionEntries.map((entry) => ({
    id: entry.id,
    kind: entry.source === "rule" ? "distribution" : "direct_distribution",
    date: toDateString(entry.createdAt),
    title: entry.title,
    detail:
      entry.splits.length === 1
        ? (entry.splits[0]?.categoryNameSnapshot ?? "—")
        : `${entry.splits.length} categories`,
    status: entry.status,
    totalAmountMilliunits: entry.totalAmountMilliunits,
    createdAt: entry.createdAt,
    categoryNames: entry.splits.map((s) => s.categoryNameSnapshot),
  }));

  const fromTransfer: AssignmentLogEntry[] = transferHistory.map((h) => {
    const single = h.splits.length === 1 ? h.splits[0] : undefined;
    return {
      id: h.id,
      kind: "transfer",
      date: toDateString(h.createdAt),
      title: "Transfer",
      detail: single
        ? `${single.fundsCategoryName} → ${single.spendingCategoryName}`
        : `${h.splits.length} transfers`,
      status: h.status,
      totalAmountMilliunits: h.totalMilliunits,
      createdAt: h.createdAt,
      categoryNames: h.splits.flatMap((s) => [s.fundsCategoryName, s.spendingCategoryName]),
    };
  });

  const fromSweep: AssignmentLogEntry[] = sweepHistory.map((h) => {
    const single = h.splits.length === 1 ? h.splits[0] : undefined;
    return {
      id: h.id,
      kind: "sweep",
      date: toDateString(h.createdAt),
      title: "Sweep",
      detail: single
        ? `${single.spendingCategoryName} → ${single.savingsCategoryName}`
        : `${h.splits.length} sweeps`,
      status: h.status,
      totalAmountMilliunits: h.totalMilliunits,
      createdAt: h.createdAt,
      categoryNames: h.splits.flatMap((s) => [s.spendingCategoryName, s.savingsCategoryName]),
    };
  });

  return [...fromDistribution, ...fromTransfer, ...fromSweep].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );
}
