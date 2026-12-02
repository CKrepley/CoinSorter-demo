import { eq } from "drizzle-orm";

import type { CachedCategoryGroup, SweepSplit, TransferSplit } from "@coinsorter/db/schema";
import { db } from "@coinsorter/db/client";
import { SweepHistory, TransferRule } from "@coinsorter/db/schema";

import { goalAmountForPeriod } from "../lib/goal-math";
import { logSweep } from "./sweep-history";
import { ensureSweepSettings } from "./sweep-settings";
import { logTransfer } from "./transfer-history";
import { getCachedCategories } from "./ynab-cache";

/** One engine's (Sweep Budgets') outcome for today's cron run — whether it
 * actually logged a move, and why not when it didn't (disabled, not due
 * today, or due but nothing to move). */
export interface ScheduledEngineResult {
  ran: boolean;
  reason: string;
  historyId?: string;
  totalMilliunits?: number;
  splitsCount?: number;
}

/** Same shape as `ScheduledEngineResult`, once per `TransferRule` — Funds
 * Day Transfer's rule table technically supports more than one active rule,
 * each on its own schedule, unlike Sweep's single settings row. */
export interface ScheduledTransferRuleResult extends ScheduledEngineResult {
  ruleId: string;
  ruleName: string;
}

export interface ScheduledMoneyMovesResult {
  sweep: ScheduledEngineResult;
  transfer: ScheduledTransferRuleResult[];
}

/**
 * Whether a Funds Day Transfer/Sweep schedule is due *today* —
 * the automatic-execution counterpart to each feature's own display-only
 * `nextOccurrence`/`cadenceLabel` helpers (transfer-section.tsx,
 * sweep-section.tsx). "biweekly" (Sweep only — `TransferRule.cadence` has
 * no such value) has no anchor date
 * to know which of the two weeks is "on" (see `SweepSettings`'s own doc
 * comment on `dayOfWeek`), so it's never automated — always reported as
 * not due, with the reason explaining why, rather than guessing wrong on a
 * real-money action.
 */
function isDueToday(
  cadence: string,
  dayOfWeek: number | null,
  dayOfMonth: number | null,
  secondDayOfMonth: number | null = null,
): { due: boolean; reason?: string } {
  const now = new Date();
  if (cadence === "weekly") {
    if (dayOfWeek == null) return { due: false, reason: "no day of week configured" };
    return dayOfWeek === now.getDay()
      ? { due: true }
      : { due: false, reason: "not the configured day of week" };
  }
  if (cadence === "monthly") {
    if (dayOfMonth == null && secondDayOfMonth == null) {
      return { due: false, reason: "no day of month configured" };
    }
    return dayOfMonth === now.getDate() || secondDayOfMonth === now.getDate()
      ? { due: true }
      : { due: false, reason: "not the configured day of month" };
  }
  if (cadence === "biweekly") {
    return {
      due: false,
      reason: 'biweekly has no anchor date to know which week is "on" — not automated yet',
    };
  }
  return { due: false, reason: `unknown cadence "${cadence}"` };
}

function findGroup(groups: CachedCategoryGroup[], name: string) {
  return groups.find((g) => !g.hidden && g.name === name);
}

/**
 * Every active `TransferRule` due today, executed via `logTransfer` — a
 * server-side port of `computeTransferSplits` in transfer-section.tsx
 * (which the Distribution page's own "Manually Trigger" button still uses
 * client-side), using `goal-math.ts`'s ported amortization formula instead
 * of the client's `goalAmountForPeriod`. One result per active rule, not
 * just the ones that actually ran, so a skipped rule's reason is visible in
 * the cron's own response.
 */
async function runScheduledTransfers(
  categoryGroups: CachedCategoryGroup[],
): Promise<ScheduledTransferRuleResult[]> {
  const rules = await db.query.TransferRule.findMany({ where: eq(TransferRule.active, true) });
  if (rules.length === 0) return [];

  const wires = await db.query.ReservoirRule.findMany();
  const fundsById = new Map((findGroup(categoryGroups, "Funds")?.categories ?? []).map((c) => [c.id, c]));
  const spendingById = new Map((findGroup(categoryGroups, "Spending")?.categories ?? []).map((c) => [c.id, c]));

  const results: ScheduledTransferRuleResult[] = [];
  for (const rule of rules) {
    const { due, reason } = isDueToday(rule.cadence, rule.dayOfWeek, rule.dayOfMonth);
    if (!due) {
      results.push({ ruleId: rule.id, ruleName: rule.name, ran: false, reason: reason ?? "not due today" });
      continue;
    }

    const period = rule.cadence === "weekly" ? "weekly" : "monthly";
    const factor = rule.scalarPercent / 100;
    const splits: TransferSplit[] = [];
    for (const wire of wires) {
      const fundsCat = fundsById.get(wire.savingsCategoryId);
      const spendingCat = spendingById.get(wire.spendingCategoryId);
      if (!fundsCat || !spendingCat) continue;
      const amount = goalAmountForPeriod(spendingCat, period);
      if (amount == null) continue;
      const scaled = Math.round(amount * factor);
      if (scaled <= 0) continue;
      splits.push({
        fundsCategoryId: fundsCat.id,
        fundsCategoryName: fundsCat.name,
        spendingCategoryId: spendingCat.id,
        spendingCategoryName: spendingCat.name,
        amountMilliunits: scaled,
        balanceBeforeMilliunits: spendingCat.balance,
        balanceAfterMilliunits: spendingCat.balance + scaled,
      });
    }

    if (splits.length === 0) {
      results.push({
        ruleId: rule.id,
        ruleName: rule.name,
        ran: false,
        reason: "due today, but no wired category currently has a positive computed amount",
      });
      continue;
    }

    const totalMilliunits = splits.reduce((sum, s) => sum + s.amountMilliunits, 0);
    const row = await logTransfer({
      transferRuleId: rule.id,
      ruleNameSnapshot: rule.name,
      scalarPercent: rule.scalarPercent,
      splits,
      totalMilliunits,
      triggeredBy: "automatic",
    });
    results.push({
      ruleId: rule.id,
      ruleName: rule.name,
      ran: true,
      reason: `logged $${(totalMilliunits / 1000).toFixed(2)} across ${splits.length} split(s)`,
      historyId: row.id,
      totalMilliunits,
      splitsCount: splits.length,
    });
  }
  return results;
}

/**
 * Sweep Budgets, run today via `logSweep` if `SweepSettings.enabled` and
 * due — a server-side port of `SweepSection`'s own split computation
 * (`balance - goalTarget` per sweep-enabled, wired Spending category).
 */
async function runScheduledSweep(categoryGroups: CachedCategoryGroup[]): Promise<ScheduledEngineResult> {
  const settings = await ensureSweepSettings();
  if (!settings.enabled) return { ran: false, reason: "Sweep Budgets is disabled" };

  const { due, reason } = isDueToday(
    settings.cadence,
    settings.dayOfWeek,
    settings.dayOfMonth,
    settings.secondDayOfMonth,
  );
  if (!due) return { ran: false, reason: reason ?? "not due today" };

  const wires = await db.query.SavingsSweepRule.findMany();
  const spendingById = new Map((findGroup(categoryGroups, "Spending")?.categories ?? []).map((c) => [c.id, c]));
  const savingsById = new Map((findGroup(categoryGroups, "Savings")?.categories ?? []).map((c) => [c.id, c]));

  const splits: SweepSplit[] = [];
  for (const wire of wires) {
    if (!wire.sweepEnabled || !wire.savingsCategoryId || !wire.savingsCategoryNameSnapshot) continue;
    const spendingCat = spendingById.get(wire.spendingCategoryId);
    const savingsCat = savingsById.get(wire.savingsCategoryId);
    if (!spendingCat || !savingsCat) continue;
    const excess = Math.max(0, spendingCat.balance - (spendingCat.goalTarget ?? 0));
    if (excess <= 0) continue;
    splits.push({
      spendingCategoryId: spendingCat.id,
      spendingCategoryName: spendingCat.name,
      savingsCategoryId: wire.savingsCategoryId,
      savingsCategoryName: wire.savingsCategoryNameSnapshot,
      amountMilliunits: excess,
      balanceBeforeMilliunits: savingsCat.balance,
      balanceAfterMilliunits: savingsCat.balance + excess,
      spendingBalanceBeforeMilliunits: spendingCat.balance,
    });
  }

  if (splits.length === 0) {
    return {
      ran: false,
      reason: "due today, but no sweep-enabled wired category currently has a balance above its goal",
    };
  }

  const totalMilliunits = splits.reduce((sum, s) => sum + s.amountMilliunits, 0);
  const row = await logSweep({ splits, totalMilliunits, triggeredBy: "automatic" });
  return {
    ran: true,
    reason: `logged $${(totalMilliunits / 1000).toFixed(2)} across ${splits.length} split(s)`,
    historyId: row.id,
    totalMilliunits,
    splitsCount: splits.length,
  };
}

/**
 * The category snapshot as it stands after today's sweep, so a Funds Day
 * Transfer on the same tick logs post-sweep Spending balances. A previewed
 * ("Local Testing") sweep already shows up in a fresh `getCachedCategories`
 * read via its overlay; real writes don't touch the cache, so the splits that
 * actually applied are subtracted here.
 */
async function categoryGroupsAfterSweep(historyId: string, fallback: CachedCategoryGroup[]) {
  const [fresh, row] = await Promise.all([
    getCachedCategories(),
    db.query.SweepHistory.findFirst({ where: eq(SweepHistory.id, historyId) }),
  ]);
  const swept = new Map(
    (row?.splits ?? []).filter((s) => s.applied).map((s) => [s.spendingCategoryId, s.amountMilliunits]),
  );
  return (fresh?.categoryGroups ?? fallback).map((group) => ({
    ...group,
    categories: group.categories.map((category) => {
      const amount = swept.get(category.id);
      return amount ? { ...category, balance: category.balance - amount } : category;
    }),
  }));
}

/**
 * The single daily Vercel Cron entry point for both automatic money
 * moves — Sweep Budgets first, then Funds Day Transfer — run sequentially (not
 * in parallel) so two real-money-moving YNAB write paths never race each other
 * on the same cron tick. The order matters on a day both are due: the sweep
 * takes each Spending category's excess *before* Funds Day adds new money, so
 * it can't sweep part of what was just transferred. A sweep that throws is
 * reported in its own result and doesn't stop the transfers. Each engine's own
 * `enabled`/`active` toggle (the same one shown on the Distribution page) gates
 * whether it runs at all; "Local Testing" then gates, underneath that, whether
 * a due-and-enabled run actually writes to real YNAB or just previews locally —
 * see `logSweep`/`logTransfer`. Called from
 * `/api/cron/run-scheduled-money-moves`.
 */
export async function runScheduledMoneyMoves(): Promise<ScheduledMoneyMovesResult> {
  const categories = await getCachedCategories();
  if (!categories) {
    const reason = "No cached YNAB categories yet — nothing to schedule against.";
    return {
      sweep: { ran: false, reason },
      transfer: [],
    };
  }

  let sweep: ScheduledEngineResult;
  try {
    sweep = await runScheduledSweep(categories.categoryGroups);
  } catch (err) {
    console.error("Scheduled Sweep Budgets failed", err);
    sweep = { ran: false, reason: `failed: ${err instanceof Error ? err.message : String(err)}` };
  }

  const categoryGroups = sweep.historyId
    ? await categoryGroupsAfterSweep(sweep.historyId, categories.categoryGroups)
    : categories.categoryGroups;
  const transfer = await runScheduledTransfers(categoryGroups);
  return { sweep, transfer };
}
