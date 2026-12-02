import { desc, inArray } from "drizzle-orm";

import { db } from "@coinsorter/db/client";
import {
  DirectDistribution,
  DirectDistributionSplit,
  DistributionHistory,
  DistributionSplit,
  PaycheckRuleMatch,
} from "@coinsorter/db/schema";

import { getCachedCategories } from "./ynab-cache";

const UNKNOWN_GROUP_NAME = "Other";

export interface DistributionLogSplit {
  ynabCategoryId: string;
  categoryNameSnapshot: string;
  amountMilliunits: number;
  /** Looked up from the cached categories at read time (not snapshotted with
   * the split — a group id was, but never its name) — see `groupNameById`
   * below. Falls back to `UNKNOWN_GROUP_NAME` for a split whose category or
   * group has since disappeared from the cache. */
  categoryGroupName: string;
  /** Null for a split logged before these columns existed. */
  balanceBeforeMilliunits: number | null;
  balanceAfterMilliunits: number | null;
}

export interface DistributionLogEntry {
  id: string;
  source: "rule" | "direct";
  status: string;
  /** Either "Ready to Assign" (a direct distribution) or the paycheck
   * rule's name — no payee/transaction detail, which isn't meaningful once
   * the money's been split across categories. */
  title: string;
  totalAmountMilliunits: number;
  createdAt: Date;
  reversedAt: Date | null;
  /** Set when status is "failed"/"reverse_failed" — see the schema-file
   * comment on `DistributionHistory.failureReason`. */
  failureReason: string | null;
  splits: DistributionLogSplit[];
}

/**
 * The Distribution Log on the Distribution page — every category allocation
 * ever previewed, whether it came from a paycheck rule match (`DistributeForm`,
 * manual or scheduled-match-driven) or a direct "Ready to Assign" split
 * (`DirectDistributeForm` on the Home page). Merges the two separate
 * histories (see the schema-file comment on `DirectDistribution` for why
 * they're separate tables) into one reverse-chronological feed for display,
 * each entry carrying its splits so the log can show every category an
 * allocation went to without a follow-up request per row.
 */
export async function listDistributionLog(): Promise<DistributionLogEntry[]> {
  const [ruleHistory, directHistory, categories] = await Promise.all([
    db.query.DistributionHistory.findMany({
      orderBy: desc(DistributionHistory.createdAt),
      limit: 100,
    }),
    db.query.DirectDistribution.findMany({
      where: inArray(DirectDistribution.status, [
        "previewed",
        "applying",
        "applied",
        "failed",
        "reversed",
        "reverse_failed",
      ]),
      orderBy: desc(DirectDistribution.createdAt),
      limit: 100,
    }),
    getCachedCategories(),
  ]);

  const groupNameById = new Map<string, string>();
  for (const group of categories?.categoryGroups ?? []) {
    groupNameById.set(group.id, group.name);
  }
  const groupNameFor = (ynabCategoryGroupId: string | null) =>
    (ynabCategoryGroupId ? groupNameById.get(ynabCategoryGroupId) : undefined) ??
    UNKNOWN_GROUP_NAME;

  const ruleHistoryIds = ruleHistory.map((h) => h.id);
  const directHistoryIds = directHistory.map((h) => h.id);
  const matchIds = ruleHistory.map((h) => h.paycheckRuleMatchId);

  const [ruleSplits, directSplits, matches] = await Promise.all([
    ruleHistoryIds.length
      ? db.query.DistributionSplit.findMany({
          where: inArray(DistributionSplit.distributionHistoryId, ruleHistoryIds),
        })
      : Promise.resolve([]),
    directHistoryIds.length
      ? db.query.DirectDistributionSplit.findMany({
          where: inArray(DirectDistributionSplit.directDistributionId, directHistoryIds),
        })
      : Promise.resolve([]),
    matchIds.length
      ? db.query.PaycheckRuleMatch.findMany({ where: inArray(PaycheckRuleMatch.id, matchIds) })
      : Promise.resolve([]),
  ]);

  const matchById = new Map(matches.map((m) => [m.id, m]));

  const ruleEntries: DistributionLogEntry[] = ruleHistory.map((h) => {
    const match = matchById.get(h.paycheckRuleMatchId);
    return {
      id: h.id,
      source: "rule",
      status: h.status,
      title: match?.ruleNameSnapshot ?? "Paycheck rule",
      totalAmountMilliunits: h.totalAmountMilliunits,
      createdAt: h.createdAt,
      reversedAt: h.reversedAt,
      failureReason: h.failureReason,
      splits: ruleSplits
        .filter((s) => s.distributionHistoryId === h.id)
        .map((s) => ({
          ynabCategoryId: s.ynabCategoryId,
          categoryNameSnapshot: s.categoryNameSnapshot,
          amountMilliunits: s.amountMilliunits,
          categoryGroupName: groupNameFor(s.ynabCategoryGroupId),
          balanceBeforeMilliunits: s.balanceBeforeMilliunits,
          balanceAfterMilliunits: s.balanceAfterMilliunits,
        })),
    };
  });

  const directEntries: DistributionLogEntry[] = directHistory.map((d) => {
    const splits = directSplits
      .filter((s) => s.directDistributionId === d.id)
      .map((s) => ({
        ynabCategoryId: s.ynabCategoryId,
        categoryNameSnapshot: s.categoryNameSnapshot,
        amountMilliunits: s.amountMilliunits,
        categoryGroupName: groupNameFor(s.ynabCategoryGroupId),
        balanceBeforeMilliunits: s.balanceBeforeMilliunits,
        balanceAfterMilliunits: s.balanceAfterMilliunits,
      }));
    return {
      id: d.id,
      source: "direct",
      status: d.status,
      title: "Ready to Assign",
      // NOT `d.totalAmountMilliunits` — that column is the triggering
      // transaction's own full amount (set once at `getOrCreate` time and
      // never updated by `apply`), which can now be more than what was
      // actually allocated since a distribution no longer has to cover the
      // whole transaction (see `direct-distribute-form.tsx`). What the log
      // should show is what was actually distributed: the splits' own sum.
      totalAmountMilliunits: splits.reduce((acc, s) => acc + s.amountMilliunits, 0),
      createdAt: d.createdAt,
      reversedAt: d.reversedAt,
      failureReason: d.failureReason,
      splits,
    };
  });

  return [...ruleEntries, ...directEntries].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );
}
