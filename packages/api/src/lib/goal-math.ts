/**
 * Server-side port of the pure goal-amortization math from the web app's
 * `goal-category-table.tsx` (`goalCycleDays`/`goalPeriodAmounts`/
 * `goalAmountForPeriod`) — duplicated here rather than imported, since
 * `apps/web` depends on `@coinsorter/api` and never the reverse. This is
 * the one place outside the browser that needs the exact same "amortize a
 * goal to a weekly/monthly figure" math: the scheduled Funds Day Transfer
 * cron run (`services/scheduled-money-moves.ts`), which has no
 * client-rendered page to compute it from. Keep these two copies in sync —
 * if the frontend's amortization formula ever changes, mirror the change
 * here too. Only the weekly/monthly cases are needed here (Funds Day
 * Transfer's own `TransferRule.cadence` is never biweekly), unlike the
 * frontend's version which also supports biweekly for its own UI toggle.
 */

export interface GoalMathCategory {
  goalType: "TB" | "TBD" | "MF" | "NEED" | "DEBT" | null;
  goalCadence: number | null;
  goalCadenceFrequency: number | null;
  goalTarget: number | null;
  goalTargetMonth: string | null;
  goalOverallLeft: number | null;
}

/** Cycle length in days for a periodic goal (MF/NEED/DEBT) — null for
 * non-periodic goal types (TB, TBD) or no goal at all. */
function goalCycleDays(category: GoalMathCategory): number | null {
  if (category.goalType !== "MF" && category.goalType !== "NEED" && category.goalType !== "DEBT") {
    return null;
  }
  const cadence = category.goalCadence ?? 0;
  const freq = category.goalCadenceFrequency ?? 1;
  if (cadence === 1) return 30.44 * freq;
  if (cadence === 2) return 7 * freq;
  if (cadence === 13) return 365.25 * freq;
  if (cadence >= 3 && cadence <= 12) return 30.44 * (cadence - 1);
  if (cadence === 14) return 365.25 * 2;
  return null;
}

/** Days from today until a "YYYY-MM-DD" date — null if unparseable. */
function daysUntil(dateStr: string): number | null {
  const [year, month, day] = dateStr.split("-").map(Number);
  if (!year || !month || !day) return null;
  const target = new Date(year, month - 1, day).getTime();
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return (target - startOfToday) / 86_400_000;
}

/**
 * The goal amount amortized into weekly/monthly/yearly equivalents — null
 * when the category has no goal, an ongoing balance goal with no date (TB),
 * or a by-date goal that's already overdue/fully funded. See the frontend
 * `goalPeriodAmounts`'s own doc comment for the two-shapes rationale
 * (recurring goal vs. one-time by-date goal).
 */
export function goalPeriodAmounts(
  category: GoalMathCategory,
): { weekly: number; monthly: number; yearly: number } | null {
  const cycleDays = goalCycleDays(category);
  if (cycleDays != null && category.goalTarget) {
    const perDay = category.goalTarget / cycleDays;
    return { weekly: perDay * 7, monthly: perDay * 30.44, yearly: perDay * 365.25 };
  }

  if (category.goalTargetMonth) {
    const remaining = category.goalOverallLeft ?? category.goalTarget ?? 0;
    const days = daysUntil(category.goalTargetMonth);
    if (remaining <= 0 || days == null || days <= 0) return null;
    const perDay = remaining / days;
    return { weekly: perDay * 7, monthly: perDay * 30.44, yearly: perDay * 365.25 };
  }

  return null;
}

/** `goalPeriodAmounts` narrowed to the one period a caller actually wants —
 * `TransferRule.cadence` is always "weekly" or "monthly", never biweekly. */
export function goalAmountForPeriod(
  category: GoalMathCategory,
  period: "weekly" | "monthly",
): number | null {
  const amounts = goalPeriodAmounts(category);
  if (!amounts) return null;
  return period === "weekly" ? amounts.weekly : amounts.monthly;
}
