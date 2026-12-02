"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { RouterOutputs } from "@coinsorter/api";
import { useTRPC } from "~/trpc/react";
import { useEditMode } from "./edit-mode-context";

export function formatMilliunits(m: number): string {
  return (m / 1000).toLocaleString(undefined, {
    style: "currency",
    currency: "USD",
  });
}

type Snapshot = NonNullable<RouterOutputs["distribution"]["categories"]["list"]>;
type CategoryGroup = Snapshot["categoryGroups"][number];
export type Category = CategoryGroup["categories"][number];

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function ordinal(day: number): string {
  if (day % 10 === 1 && day % 100 !== 11) return `${day}st`;
  if (day % 10 === 2 && day % 100 !== 12) return `${day}nd`;
  if (day % 10 === 3 && day % 100 !== 13) return `${day}rd`;
  return `${day}th`;
}

/** `goal_target_month` is, despite the name, a full "YYYY-MM-DD" due date
 * for TBD goals and for any recurring goal whose cadence is longer than a
 * month — parsed by hand (not `Date`) to dodge local-timezone-vs-UTC
 * off-by-one-day bugs. */
export function formatGoalDate(dateStr: string): string {
  const [year, month, day] = dateStr.split("-");
  return `${Number(month)}/${Number(day)}/${year}`;
}

/** Calendar-month length of one cadence period, for cadences whose due date
 * is a full "YYYY-MM-DD" rather than a day-of-week/day-of-month (see
 * `cadenceLabel`) — null for a one-time goal (cadence 0/null, or weekly,
 * which has no date to roll forward). */
function goalPeriodMonths(cadence: number | null, frequency: number | null): number | null {
  const freq = frequency ?? 1;
  switch (cadence) {
    case 1:
      return freq; // every N months
    case 13:
      return freq * 12; // every N years
    case 14:
      return 24; // every 2 years
    default:
      // 3-12 are fixed "every N months" (N = cadence - 1); 0/null (one-time)
      // and 2 (weekly, shown as a weekday name, not a date) don't recur by
      // calendar month at all.
      return cadence != null && cadence >= 3 && cadence <= 12 ? cadence - 1 : null;
  }
}

/**
 * A recurring goal's stored due date (real YNAB data, refreshed only on
 * explicit user action — see `YnabCategoryCache` — or a CoinSorter-local
 * override, which is never advanced automatically once saved) can lag
 * behind today by one or more whole cadence periods. This rolls it forward,
 * period by period, until it lands on or after today, so a yearly goal due
 * "11/20/25" still displays as the upcoming "11/20/26" instead of a stale
 * past date. One-time goals (TBD, or a NEED/DEBT with a fixed target date —
 * `goalPeriodMonths` returns null for those) pass through unchanged, since
 * "the next occurrence" isn't meaningful for a goal that only happens once.
 */
export function nextGoalTargetMonth(
  dateStr: string,
  cadence: number | null,
  frequency: number | null,
): string {
  const periodMonths = goalPeriodMonths(cadence, frequency);
  if (periodMonths == null) return dateStr;

  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  let year = y;
  let month = m;

  const now = new Date();
  const todayY = now.getFullYear();
  const todayM = now.getMonth() + 1;
  const todayD = now.getDate();
  while (
    year < todayY ||
    (year === todayY && month < todayM) ||
    (year === todayY && month === todayM && d < todayD)
  ) {
    month += periodMonths;
    year += Math.floor((month - 1) / 12);
    month = ((month - 1) % 12) + 1;
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * How often a recurring goal (NEED/MF/DEBT) repeats, per the YNAB API's
 * `goal_cadence`/`goal_cadence_frequency`: 0/1/2/13 are a repeat *unit*
 * (none/monthly/weekly/yearly) multiplied by the frequency; 3-12 and 14 are
 * fixed "every N months"/"every 2 years" values where frequency is ignored.
 */
function cadenceLabel(cadence: number, frequency: number | null): string | null {
  const freq = frequency ?? 1;
  if (cadence === 0) return null;
  if (cadence === 1) return freq <= 1 ? "Monthly" : `Every ${freq} months`;
  if (cadence === 2) return freq <= 1 ? "Weekly" : `Every ${freq} weeks`;
  if (cadence === 13) return freq <= 1 ? "Yearly" : `Every ${freq} years`;
  if (cadence >= 3 && cadence <= 12) return `Every ${cadence - 1} months`;
  if (cadence === 14) return "Every 2 years";
  return null;
}

/**
 * The major time frame a category's goal belongs to (its cadence) — e.g.
 * "Monthly", "Every 6 months", "Yearly", "By target date". Every category
 * on the same cadence shares this value regardless of which specific day
 * it's due, so it's also what the table groups/sub-headers on.
 */
function majorTimeframe(category: Category): string {
  switch (category.goalType) {
    case "TBD":
      return "By target date";
    case "TB":
      return "Ongoing balance target";
    case "MF":
    case "NEED":
    case "DEBT": {
      const label = cadenceLabel(category.goalCadence ?? 0, category.goalCadenceFrequency);
      if (label) return label;
      // cadence 0 ("None") with a target date is a one-time "save up to a
      // balance by this date" goal, not a recurring one — e.g. YNAB reports
      // "PMI Removal" as goalType NEED with cadence 0, not TBD.
      return category.goalTargetMonth ? "By target date" : "No recurring schedule";
    }
    default:
      return "No goal";
  }
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "11th of May" — the month/day a yearly goal recurs on, parsed by hand
 * (not `Date`) for the same local-timezone-vs-UTC reason as `formatGoalDate`. */
function ordinalDayOfMonth(dateStr: string): string {
  const [, month, day] = dateStr.split("-").map(Number);
  return `${ordinal(day ?? 0)} of ${MONTH_NAMES[(month ?? 1) - 1]}`;
}

/** The "Every N months" prefix for a cadence whose due date is an exact
 * date rather than a day-of-week/day-of-month, and whose month (unlike a
 * yearly cadence's) isn't fixed cycle to cycle — cadence 1 with frequency >
 * 1, or the fixed 3-12 range — phrased as a standalone "Every ___" clause so
 * it can be combined with that date below. */
function everyMonthsPrefix(cadence: number, frequency: number): string {
  if (cadence >= 3 && cadence <= 12) return `Every ${cadence - 1} Months`;
  return `Every ${frequency} Months`;
}

/**
 * Frequency and target date combined into one human phrase — e.g. "Last Day
 * of Every Month", "3rd of Every Month", "Every Friday", "11th of Every
 * May", "Every 3 Years on the 11th of May", "Every 6 Months on 11/1/2026",
 * or "By 11/1/2008" for a one-time goal. Cadences whose due date is a
 * day-of-week/day-of-month (weekly, plain monthly) don't need an exact date
 * at all; a yearly cadence recurs on the same month/day every time, so it's
 * shown as that instead of a full date; everything else (every N months)
 * moves to a different date each cycle, so it needs the actual next due
 * date via `goal_target_month` (e.g. a goal on a 6-month cadence alternates
 * between two dates six months apart, never just "the 1st").
 */
function scheduleLabel(category: Category): string {
  switch (category.goalType) {
    case "TBD":
      return category.goalTargetMonth ? `By ${formatGoalDate(category.goalTargetMonth)}` : "—";
    case "TB":
      return "—";
    case "MF":
    case "NEED":
    case "DEBT": {
      const cadence = category.goalCadence ?? 0;
      const frequency = category.goalCadenceFrequency ?? 1;
      if (cadence === 0) {
        // one-time "save up to a balance by this date" goal — see the
        // comment on `majorTimeframe`.
        return category.goalTargetMonth ? `By ${formatGoalDate(category.goalTargetMonth)}` : "—";
      }
      if (cadence === 2) {
        const day = category.goalDay != null ? WEEKDAY_NAMES[category.goalDay] : null;
        if (frequency <= 1) return day ? `Every ${day}` : "Weekly";
        return day ? `Every ${frequency} Weeks on ${day}` : `Every ${frequency} Weeks`;
      }
      const isMonthly = cadence === 1 && frequency <= 1;
      if (isMonthly) {
        return category.goalDay != null
          ? `${ordinal(category.goalDay)} of Every Month`
          : "Last Day of Every Month";
      }
      if (cadence === 13 || cadence === 14) {
        const nextDate = category.goalTargetMonth
          ? nextGoalTargetMonth(category.goalTargetMonth, cadence, frequency)
          : null;
        if (!nextDate) return cadence === 14 ? "Every 2 Years" : "Every Year";
        if (cadence === 13 && frequency <= 1) {
          const [, month, day] = nextDate.split("-").map(Number);
          return `${ordinal(day ?? 0)} of Every ${MONTH_NAMES[(month ?? 1) - 1]}`;
        }
        const years = cadence === 14 ? 2 : frequency;
        return `Every ${years} Years on the ${ordinalDayOfMonth(nextDate)}`;
      }
      const prefix = everyMonthsPrefix(cadence, frequency);
      const date = category.goalTargetMonth
        ? formatGoalDate(nextGoalTargetMonth(category.goalTargetMonth, cadence, frequency))
        : null;
      return date ? `${prefix} on ${date}` : prefix;
    }
    default:
      return "—";
  }
}

/** Cycle length in days for a periodic goal (MF/NEED/DEBT) — null for
 * non-periodic goal types (TB, TBD) or no goal at all, since those have no
 * cycle to amortize a weekly/monthly/yearly amount over. */
function goalCycleDays(category: Category): number | null {
  if (category.goalType !== "MF" && category.goalType !== "NEED" && category.goalType !== "DEBT") {
    return null;
  }
  const cadence = category.goalCadence ?? 0;
  const freq = category.goalCadenceFrequency ?? 1;
  if (cadence === 1) return 30.44 * freq;
  if (cadence === 2) return 7 * freq;
  // Yearly cycles are counted as whole months (12 × the month length), not
  // 365.25 days, so a yearly goal's monthly/bi-weekly share divides evenly:
  // $1,200/yr is exactly $100/mo and $50/paycheck, not $100.008.
  if (cadence === 13) return 30.44 * 12 * freq;
  if (cadence >= 3 && cadence <= 12) return 30.44 * (cadence - 1);
  if (cadence === 14) return 30.44 * 24;
  return null;
}

/** Used only to order buckets shortest cycle first (Weekly, Monthly, Every
 * N months, Yearly, …); non-periodic buckets (by date / ongoing / no goal)
 * sort after every periodic one. */
function timeframeRank(category: Category): number {
  const days = goalCycleDays(category);
  if (days != null) return days;
  if (category.goalType === "TBD" || category.goalTargetMonth) return Number.MAX_SAFE_INTEGER - 2;
  if (category.goalType === "TB") return Number.MAX_SAFE_INTEGER - 1;
  return Number.MAX_SAFE_INTEGER;
}

/** Days from today until a "YYYY-MM-DD" date — null if unparseable. Uses
 * the real current date (unlike `formatGoalDate`, this needs actual
 * elapsed time, not just display), floored to whole days at local midnight
 * so "today" doesn't count as a fraction of a day. */
function daysUntil(dateStr: string): number | null {
  const [year, month, day] = dateStr.split("-").map(Number);
  if (!year || !month || !day) return null;
  const target = new Date(year, month - 1, day).getTime();
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return (target - startOfToday) / 86_400_000;
}

export type GoalSeedPeriod = "weekly" | "biweekly" | "monthly";

/**
 * Every goal category pre-filled with one period's worth of its
 * weekly-amortized goal amount — the shared "Weekly/Bi-Weekly/Monthly
 * Goals" quick-fill buttons in both distribute modals. Categories in a
 * hidden group card are skipped entirely (not assigned anything), same as
 * a user manually excluding that whole card from this distribution.
 */
export function goalPeriodSeededAmounts(
  categoryGroups: { id: string; categories: Category[] }[] | undefined,
  hiddenCategoryGroupIds: Set<string>,
  hiddenCategoryIds: Set<string>,
  period: GoalSeedPeriod,
): Record<string, string> {
  const seeded: Record<string, string> = {};
  for (const group of categoryGroups ?? []) {
    if (hiddenCategoryGroupIds.has(group.id)) continue;
    for (const cat of group.categories) {
      if (hiddenCategoryIds.has(cat.id)) continue;
      // Already fully funded — a recurring goal's amortized amount (unlike
      // a by-date goal's) doesn't account for that on its own, so
      // re-assigning it here would just pile more on top of a goal that's
      // already met. Judged by the real balance, not `goalUnderFunded`:
      // for a repeating goal YNAB scopes that to the current cycle's funded
      // amount, so a yearly goal that just paid out and rolled to next
      // year's due date reads as "met" while its balance is back near zero.
      //
      // Recurring goals (weekly/monthly/yearly…) are exempt: their per-period
      // share is a fixed slice of the goal regardless of what's already
      // banked, and a category holding a reserve well above one cycle's
      // target (Emergency, sinking funds) would otherwise be skipped every
      // time — the buttons would leave it at 0/untouched instead of filling
      // its monthly or bi-weekly portion.
      if (goalCycleDays(cat) == null && cat.goalTarget && cat.balance >= cat.goalTarget) continue;
      const amounts = goalPeriodAmounts(cat);
      if (!amounts) continue;
      const milliunits =
        period === "weekly"
          ? amounts.weekly
          : period === "monthly"
            ? amounts.monthly
            : biweeklyGoalAmount(cat, amounts);
      if (milliunits) seeded[cat.id] = (milliunits / 1000).toFixed(2);
    }
  }
  return seeded;
}

/**
 * Every goal category pre-filled with exactly what's left to bring its
 * balance up to its goal target — the "Remaining Goal" quick-fill button
 * next to Weekly/Bi-Weekly/Monthly Goals in both distribute modals and the
 * rule template editor. Deliberately `goalTarget - balance` (clamped to 0),
 * not YNAB's own `goalOverallLeft`/`goalUnderFunded` — those are scoped to
 * the *current cycle's funded amount* for a repeating goal, which can differ
 * from the category's actual balance (see the doc comment on the goal
 * figure in `CategorySplitGrid`); this button's whole point is "make the
 * balance hit the target," so it needs the real balance-based gap. Skips a
 * category already at or past its target, and (same as
 * `goalPeriodSeededAmounts`) anything in a hidden group card.
 */
export function remainingGoalSeededAmounts(
  categoryGroups: { id: string; categories: Category[] }[] | undefined,
  hiddenCategoryGroupIds: Set<string>,
  hiddenCategoryIds: Set<string>,
): Record<string, string> {
  const seeded: Record<string, string> = {};
  for (const group of categoryGroups ?? []) {
    if (hiddenCategoryGroupIds.has(group.id)) continue;
    for (const cat of group.categories) {
      if (hiddenCategoryIds.has(cat.id)) continue;
      const target = goalTargetTotal(cat);
      if (!target) continue;
      // A real `goalTarget` is a savings-style total the category's own
      // `balance` counts up toward, so "remaining" is that subtraction. The
      // `goalOverallLeft`-derived fallback total (see `goalTargetTotal`) is
      // already YNAB's own "what's left overall" for that goal shape —
      // `balance` isn't a reliable stand-in for "funded so far" there (see
      // that function's doc comment), so use it directly instead.
      const remaining = cat.goalTarget
        ? target - Math.max(0, cat.balance)
        : Math.max(0, cat.goalOverallLeft ?? 0);
      if (remaining > 0) seeded[cat.id] = (remaining / 1000).toFixed(2);
    }
  }
  return seeded;
}

/**
 * The category's real total goal amount for display — `goalTarget` for
 * every ordinary goal, except a one-time by-date goal (TBD, or a DEBT/NEED
 * goal with cadence 0 and a target date) tied to a real payoff/debt account,
 * where YNAB reports `goalTarget` as 0 and only tracks the actual total via
 * `goalOverallFunded` + `goalOverallLeft` instead. Verified against a real
 * "Care Credit" TBD goal on the Credit Card Payments group: `goalTarget: 0`,
 * `goalOverallFunded: 469170`, `goalOverallLeft: 1183830` — their sum
 * ($1,653.00) is what YNAB's own `goalPercentageComplete` (28%) is actually
 * a percentage of, not `goalTarget`. Without this, that category's "by
 * target date" (calculation-style) goal looked on the Schedule page like it
 * had no goal at all — Target showed "—" despite a real due date and
 * calculated payoff amount. Null when there's no real goal amount either way.
 */
export function goalTargetTotal(category: Category): number | null {
  if (category.goalTarget) return category.goalTarget;
  if (category.goalOverallFunded != null && category.goalOverallLeft != null) {
    const total = category.goalOverallFunded + category.goalOverallLeft;
    return total > 0 ? total : null;
  }
  return null;
}

/**
 * The goal amount amortized into weekly/monthly/yearly equivalents — null
 * when the category has no goal, an ongoing balance goal with no date (TB),
 * or a by-date goal that's already overdue/fully funded.
 *
 * Two different goals need two different math: a recurring goal's
 * `goalTarget` IS the per-cycle amount, so it's divided by the cycle
 * length. A one-time "save up to a balance by this date" goal (TBD, or a
 * NEED/DEBT goal with cadence 0 and a target date — e.g. "PMI Removal")
 * has no cycle at all; its `goalTarget` is the *total*, so what's left to
 * save (`goalOverallLeft`) gets divided by the days remaining until the
 * target date instead.
 */
export function goalPeriodAmounts(
  category: Category,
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

/**
 * One "bi-weekly" paycheck's share of a goal. Bi-weekly and twice-a-month
 * pay are treated as the same thing here: a paycheck is half a month, so a
 * monthly goal (or any longer one, already portioned down to its monthly
 * equivalent) is exactly `monthly / 2` — two paychecks always add back up to
 * the full monthly amount. Deriving it from `weekly * 2` instead assumed 26
 * pay periods a year and left a twice-a-month budget ~8% short of a goal due
 * on the 1st. A weekly-cadence goal is the one exception: it's already
 * stated per week, so a paycheck covers exactly two of them.
 */
export function biweeklyGoalAmount(
  category: Category,
  amounts: { weekly: number; monthly: number },
): number {
  if (category.goalCadence === 2 && goalCycleDays(category) != null) return amounts.weekly * 2;
  return amounts.monthly / 2;
}

/** A recurring goal's (MF/NEED/DEBT with a cadence) monthly-equivalent
 * amount — null for anything without a per-cycle target (no goal, TB, TBD,
 * one-time by-date), whose "monthly" amount isn't a fixed property of the
 * goal. Used where a goal needs to be the source of truth for a monthly
 * figure (e.g. the Reserves page's Monthly $). */
export function recurringGoalMonthly(category: Category): number | null {
  if (goalCycleDays(category) == null || !category.goalTarget) return null;
  return goalPeriodAmounts(category)?.monthly ?? null;
}

/** The inverse of `recurringGoalMonthly`: the per-cycle `goalTarget` that
 * amortizes to the given monthly amount (a $100/mo goal is $100, a yearly
 * one is $1,200, a 6-month one is $600). Null when the category has no
 * recurring goal to write that into — nothing is safe to PATCH there. */
export function monthlyToGoalTarget(category: Category, monthlyMilliunits: number): number | null {
  const cycleDays = goalCycleDays(category);
  if (cycleDays == null || !category.goalTarget) return null;
  return Math.round((monthlyMilliunits * cycleDays) / 30.44);
}

/** Groups categories by `majorTimeframe`, buckets ordered shortest-cycle
 * first. Categories within a bucket are ordered by expense (goal Target)
 * descending, then name ascending as the tiebreak — every category in a
 * given bucket shares the same cadence/frequency (that's what the bucket
 * label encodes), so ranking by raw Target here sorts identically to
 * ranking by the amortized Weekly/Monthly/Yearly figure. */
function groupByTimeframe(categories: Category[]): { label: string; categories: Category[] }[] {
  const groups = new Map<string, Category[]>();
  for (const category of categories) {
    const label = majorTimeframe(category);
    const bucket = groups.get(label) ?? [];
    bucket.push(category);
    groups.set(label, bucket);
  }
  return [...groups.entries()]
    .map(([label, members]) => ({
      label,
      categories: members.sort((a, b) => {
        const expenseDiff = (goalTargetTotal(b) ?? 0) - (goalTargetTotal(a) ?? 0);
        return expenseDiff !== 0 ? expenseDiff : a.name.localeCompare(b.name);
      }),
      rank: Math.min(...members.map(timeframeRank)),
    }))
    .sort((a, b) => a.rank - b.rank);
}

/** Sub-header order under a note-split Bills breakdown — everything else
 * (including no note set) trails after these, alphabetically. "Subscription"
 * is a leftover value some categories still carry from before 2026-09-01,
 * when Subscriptions was split out into its own real YNAB group rather than
 * a note-based sub-split of Bills — kept here so any category that still has
 * that note doesn't silently reorder if one shows up in Bills again. */
export const BILL_NOTE_ORDER = ["Bill", "Contract", "Subscription"];

/**
 * Splits a set of categories (in practice, always the Bills group's) into
 * sub-groups by each category's YNAB note (e.g. Bill/Contract) — the note is
 * how an individual category says which of those it is. A category with no
 * note (or an unrecognized one) still shows up, under "Uncategorized",
 * rather than silently vanishing. Used by the Distribution page's Test
 * Budget form to sub-header its Bills card.
 */
export function groupCategoriesByNote(
  categories: Category[],
): { label: string; categories: Category[] }[] {
  const groups = new Map<string, Category[]>();
  for (const category of categories) {
    const label = category.note?.trim() || "Uncategorized";
    const bucket = groups.get(label) ?? [];
    bucket.push(category);
    groups.set(label, bucket);
  }
  return [...groups.entries()]
    .map(([label, members]) => ({
      label,
      categories: members.sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => {
      const rankA = BILL_NOTE_ORDER.indexOf(a.label);
      const rankB = BILL_NOTE_ORDER.indexOf(b.label);
      if (rankA === -1 && rankB === -1) return a.label.localeCompare(b.label);
      if (rankA === -1) return 1;
      if (rankB === -1) return -1;
      return rankA - rankB;
    });
}

function AmountCell({ value }: { value: number }) {
  return (
    <td
      className={`px-3 py-2 text-center font-medium tabular-nums ${value < 0 ? "text-destructive" : "text-green-600"}`}
    >
      {formatMilliunits(value)}
    </td>
  );
}

/** Goal-derived values (target amount, its weekly/monthly/yearly amortized
 * equivalents, percent complete) — blue, to visually separate "computed
 * from the goal" from the real Budgeted/Activity/Balance figures above. */
function GoalCell({ children }: { children: React.ReactNode }) {
  return (
    <td className="px-3 py-2 text-center font-medium tabular-nums text-blue-600">{children}</td>
  );
}

function formatPercent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}

/** Weekly/Monthly/Yearly amortized-goal cells — brand teal (`text-primary`,
 * theme-aware), distinct from the blue Target/％Complete goal cells above.
 * Was hardcoded `text-white`, which is invisible against this table's light
 * background in light mode — not a deliberate design choice, just a bug. */
function PeriodCell({ children }: { children: React.ReactNode }) {
  return (
    <td className="text-primary px-3 py-2 text-center font-medium tabular-nums">{children}</td>
  );
}

/** % Complete cell — green once the goal is fully funded (>= 100%), red while
 * still short of it. */
function PercentCompleteCell({ ratio }: { ratio: number | null }) {
  return (
    <td
      className={`px-3 py-2 text-center font-medium tabular-nums ${
        ratio == null ? "text-blue-600" : ratio >= 1 ? "text-green-600" : "text-destructive"
      }`}
    >
      {ratio != null ? formatPercent(ratio) : "—"}
    </td>
  );
}

export type GoalAmountPeriod = "weekly" | "biweekly" | "monthly";

/** `goalPeriodAmounts` only amortizes to weekly/monthly/yearly — biweekly is
 * just weekly doubled, the same convention a 2-week paycheck cycle uses
 * elsewhere in the app (e.g. the Reservoir Balance page's `WEEKS_PER_MONTH`
 * math). */
export function goalAmountForPeriod(category: Category, period: GoalAmountPeriod): number | null {
  const amounts = goalPeriodAmounts(category);
  if (!amounts) return null;
  if (period === "weekly") return amounts.weekly;
  if (period === "biweekly") return biweeklyGoalAmount(category, amounts);
  return amounts.monthly;
}

/** `goalPeriodAmounts`/`goalAmountForPeriod` only ever amortize a category's
 * own real goal — this converts a plain monthly milliunits figure (e.g. a
 * Budget page "what-if" adjustment, not a `Category`) using the exact same
 * weekly/biweekly convention. */
function monthlyToPeriod(monthly: number, period: GoalAmountPeriod): number {
  if (period === "monthly") return monthly;
  if (period === "biweekly") return monthly / 2;
  return monthly / (30.44 / 7);
}

/**
 * Per "hub" category id (e.g. a Funds category wired to Spending categories
 * via `reservoir.wires`), the sum of every wired category's own goal for the
 * given period — the same computation the Distribution page's Funds⇄Spending
 * wiring diagram uses to show a computed stand-in goal instead of the hub's
 * own real YNAB goal. A wired category with no goal of its own contributes
 * nothing (skipped, not counted as $0).
 *
 * `options.overrideMonthlyById` lets a caller substitute a wired category's
 * own Budget page "what-if" adjusted monthly target (see
 * `readBudgetTargetAdjustments`) in place of its real YNAB goal for this sum
 * — falling back to the real goal for any wired category not present in the
 * map. `options.scalar` (e.g. `useBudgetAdaptationLayer`'s `scalar`) then multiplies
 * every hub's final summed total. Both default to a no-op (real goals,
 * scalar 1), so existing callers that don't pass `options` are unaffected.
 */
export function computeWiredGoalByHubId(
  wires: { savingsCategoryId: string; spendingCategoryId: string }[] | undefined,
  wiredCategoryById: Map<string, Category>,
  period: GoalAmountPeriod = "monthly",
  options?: { overrideMonthlyById?: Map<string, number>; scalar?: number },
): Map<string, number> {
  const result = new Map<string, number>();
  for (const w of wires ?? []) {
    const overrideMonthly = options?.overrideMonthlyById?.get(w.spendingCategoryId);
    const amount =
      overrideMonthly != null
        ? monthlyToPeriod(overrideMonthly, period)
        : (() => {
            const wired = wiredCategoryById.get(w.spendingCategoryId);
            return wired ? goalAmountForPeriod(wired, period) : null;
          })();
    if (amount == null) continue;
    result.set(w.savingsCategoryId, (result.get(w.savingsCategoryId) ?? 0) + amount);
  }
  const scalar = options?.scalar;
  if (scalar != null && scalar !== 1) {
    for (const [id, amount] of result) result.set(id, amount * scalar);
  }
  return result;
}

/**
 * The Budget page's per-Spending-category "what-if" adjusted monthly goals
 * (`GoalBarChart`'s `adjustments`, keyed by category id) — a module-scoped
 * in-memory store, not localStorage. It needs to survive navigating away to
 * the Distribution page and back (so that page's Funds⇄Spending wiring can
 * factor these in via `useBudgetAdaptationLayer` below), which a plain
 * component-local `useState` can't do since the Budget page's component tree
 * unmounts on route change — but it must NOT survive a real page reload or a
 * new tab, which is exactly what localStorage did (indefinitely, with no
 * invalidation). That meant an edit dragged/typed but never saved — or saved
 * under an intervening fix to how the real goal itself is computed — sat
 * there forever, silently reapplying itself as "already adjusted" on some
 * future, unrelated visit to the page (reported 2026-09-16). A module-level
 * variable gives exactly the right lifetime: it lives as long as the page's
 * JS does (surviving client-side route changes), and resets to empty on
 * anything that reloads that JS (a hard refresh, a new tab).
 */
let budgetTargetAdjustments = new Map<string, number>();
const budgetTargetAdjustmentListeners = new Set<() => void>();

function notifyBudgetTargetAdjustmentListeners() {
  for (const listener of budgetTargetAdjustmentListeners) listener();
}

/** Current snapshot of the in-memory "what-if" adjustments store — see
 * `budgetTargetAdjustments`'s doc comment. Safe to call during render (it's
 * plain module state, not localStorage), unlike the old localStorage-backed
 * version this replaced. */
export function readBudgetTargetAdjustments(): Map<string, number> {
  return budgetTargetAdjustments;
}

/** Sets (or clears, via `undefined`) one category's what-if adjustment and
 * notifies every subscribed `useBudgetTargetAdjustments`/
 * `useBudgetAdaptationLayer` reader — `GoalBarChart`'s own `onAdjust` sole
 * write path. */
export function setBudgetTargetAdjustment(id: string, value: number) {
  budgetTargetAdjustments = new Map(budgetTargetAdjustments);
  budgetTargetAdjustments.set(id, value);
  notifyBudgetTargetAdjustmentListeners();
}

/** Drops each given category's what-if adjustment — called once its real
 * value has actually been saved to YNAB, so the now-redundant override
 * doesn't linger and mask a future real change to the same category. */
export function clearBudgetTargetAdjustments(ids: string[]) {
  budgetTargetAdjustments = new Map(budgetTargetAdjustments);
  for (const id of ids) budgetTargetAdjustments.delete(id);
  notifyBudgetTargetAdjustmentListeners();
}

function subscribeBudgetTargetAdjustments(listener: () => void) {
  budgetTargetAdjustmentListeners.add(listener);
  return () => budgetTargetAdjustmentListeners.delete(listener);
}

/** Live-subscribed view of the what-if adjustments store — re-renders
 * whenever `setBudgetTargetAdjustment`/`clearBudgetTargetAdjustments` fire,
 * from any component (no more `storage`/`focus`/`visibilitychange` polling
 * to approximate that, and no wait for one of those events to fire before a
 * same-tab change shows up). */
export function useBudgetTargetAdjustments(): Map<string, number> {
  return useSyncExternalStore(
    subscribeBudgetTargetAdjustments,
    () => budgetTargetAdjustments,
    () => EMPTY_BUDGET_TARGET_ADJUSTMENTS,
  );
}

/** The server/hydration snapshot — must be the SAME object on every call
 * (`useSyncExternalStore` treats a fresh `new Map()` per call as a changing
 * snapshot and errors with "getServerSnapshot should be cached"). */
const EMPTY_BUDGET_TARGET_ADJUSTMENTS = new Map<string, number>();

/**
 * The Budget page's "temporary adaptation layer" — the what-if adjustments
 * store above (module-scoped, not localStorage) plus the Overage Multiplier
 * (`AppSettings.budgetOverageMultiplier`, real DB state as of 2026-09-16 — it
 * used to be localStorage too, but that meant it never survived a different
 * browser/device or a fresh preview deployment; see the schema-file comment
 * on `AppSettings`). `scalar` is sourced from a plain `appSettings.get`
 * query, so every mounted caller shares one react-query cache entry and
 * refetches together on invalidation. Pass `enabled: false` to skip entirely
 * for a usage that doesn't need this layer (e.g. `WiringDiagram`'s
 * Spending⇄Savings usage).
 */
export function useBudgetAdaptationLayer(enabled = true): {
  overrideMonthlyById: Map<string, number>;
  scalar: number;
} {
  const trpc = useTRPC();
  const liveAdjustments = useBudgetTargetAdjustments();
  const appSettings = useQuery({ ...trpc.appSettings.get.queryOptions(), enabled });
  return {
    overrideMonthlyById: enabled ? liveAdjustments : new Map<string, number>(),
    scalar: appSettings.data?.budgetOverageMultiplier ?? 1,
  };
}

/**
 * Commits a new Overage Multiplier to the DB and refreshes every mounted
 * `useBudgetAdaptationLayer`/`appSettings.get` reader — shared by the Budget
 * page's own field and the Funds⇄Spending wiring diagram's "Funds
 * Multiplier" field, the two places this value can be edited from.
 */
export function useSetBudgetOverageMultiplier() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return useMutation(
    trpc.appSettings.setBudgetOverageMultiplier.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(trpc.appSettings.get.queryFilter()),
    }),
  );
}

/**
 * Synthesizes a "monthly, recurring" goal shape from a computed milliunits
 * amount, so a category's Target/Weekly/Monthly/Yearly figures reflect a
 * value computed elsewhere (e.g. `computeWiredGoalByHubId`) instead of its
 * own real YNAB goal. Always "under-funded" (seedable), since there's no
 * real funded-this-cycle concept for a computed goal. Temporary/read-only —
 * never written back to YNAB.
 */
export function applyComputedMonthlyGoal(category: Category, monthlyMilliunits: number): Category {
  return {
    ...category,
    goalType: "NEED",
    goalCadence: 1,
    goalCadenceFrequency: 1,
    goalDay: null,
    goalTargetMonth: null,
    goalTarget: Math.round(monthlyMilliunits),
    goalUnderFunded: 1,
    goalOverallLeft: null,
  };
}

/**
 * Returns `categoryGroups` with the "Funds" group's categories swapped for
 * computed-goal versions (see `applyComputedMonthlyGoal`), sourced from the
 * Budget page's Funds⇄Spending wiring (`reservoir.wires`) — each Funds
 * category's goal becomes the sum of its wired Spending categories' own
 * monthly goals, instead of the Funds category's own real YNAB goal. Every
 * other group passes through unchanged; if there's no "Funds" or "Spending"
 * group, or nothing's wired, the input comes back as-is. Shared by the
 * Distribute/Template modals' goal quick-fill buttons and `/schedule`'s
 * Funds table — a temporary, read-only adaptation layer (see PLAN.md's Funds
 * goal sync note); nothing here writes to YNAB.
 *
 * `options` (from `useBudgetAdaptationLayer`) layers in the Budget page's own
 * what-if Budget Target adjustments and Overage Multiplier on top of the
 * wired categories' real goals, so every consumer of this computed goal
 * (this function's callers, and the Distribution page's Funds⇄Spending
 * wiring diagram) agrees on the same adjusted amount instead of the modals/
 * `/schedule` quietly using the unscaled real-goal sum.
 */
export function withComputedFundsGoals(
  categoryGroups: CategoryGroup[],
  fundsSpendingWires: { savingsCategoryId: string; spendingCategoryId: string }[] | undefined,
  options?: { overrideMonthlyById?: Map<string, number>; scalar?: number },
): CategoryGroup[] {
  const spendingById = new Map(
    (categoryGroups.find((g) => !g.hidden && g.name === "Spending")?.categories ?? []).map(
      (c) => [c.id, c] as const,
    ),
  );
  const wiredMonthlyByFundsId = computeWiredGoalByHubId(
    fundsSpendingWires,
    spendingById,
    "monthly",
    options,
  );
  if (wiredMonthlyByFundsId.size === 0) return categoryGroups;
  return categoryGroups.map((group) => {
    if (group.name !== "Funds") return group;
    return {
      ...group,
      categories: group.categories.map((c) => {
        const monthly = wiredMonthlyByFundsId.get(c.id);
        return monthly != null ? applyComputedMonthlyGoal(c, monthly) : c;
      }),
    };
  });
}

/** Reformats a dollar-string input to always show two decimal places on
 * blur (e.g. "50" → "50.00") — same one-line idea as
 * `category-split-grid.tsx`'s `toTwoDecimals` and
 * `exchange/_components/money-input.tsx`'s, kept as its own local copy
 * rather than a shared import since this file and `category-split-grid.tsx`
 * already import from each other in the other direction. */
function toTwoDecimals(dollars: string): string {
  const n = Number(dollars);
  return dollars !== "" && !Number.isNaN(n) ? n.toFixed(2) : dollars;
}

/**
 * The Target cell in Edit Mode — a plain inline `<input>` in place of the
 * static `GoalCell`. Editing is amount-only; there's no shape/schedule
 * picker. On blur it quietly fires `ynab.setCategoryGoalTargets` — a REAL
 * write to the live YNAB budget, the same mutation the Budget page's Budget
 * Targets "Save" button uses — no dialog, no saving/pending indicator,
 * nothing blocks typing elsewhere in the table while it's in flight (see
 * that mutation's doc comment for the "Local Testing" firewall it still goes
 * through). `goalType` is always the category's own current type (or, for a
 * goal-less category, left null so the service defaults it to a fresh NEED
 * goal) — YNAB's PATCH endpoint only actually honors the amount here anyway
 * (see `updateCategoryGoal`'s ground-truth findings), so cadence/day/date
 * are never something this cell could change even if it tried. A failed
 * write reverts the field to the category's last-known real value and shows
 * a brief inline error rather than leaving the input showing an amount that
 * was never actually saved.
 */
function EditableTargetCell({ category }: { category: Category }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [value, setValue] = useState(() =>
    category.goalTarget ? (category.goalTarget / 1000).toFixed(2) : "",
  );

  // Keep the field in sync when the underlying category changes out from
  // under it (a refresh from YNAB, or the mutation below resolving and
  // refetching) — this only fires when `goalTarget` itself changes value,
  // never while the user is still typing (local `onChange`s don't touch it).
  useEffect(() => {
    setValue(category.goalTarget ? (category.goalTarget / 1000).toFixed(2) : "");
  }, [category.goalTarget]);

  const setGoal = useMutation(
    trpc.ynab.setCategoryGoalTargets.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(trpc.distribution.categories.list.queryFilter()),
      onError: () => setValue(category.goalTarget ? (category.goalTarget / 1000).toFixed(2) : ""),
    }),
  );

  const commit = () => {
    const formatted = toTwoDecimals(value);
    setValue(formatted);
    const goalTargetMilliunits = Math.round(Number(formatted || 0) * 1000);
    if (goalTargetMilliunits === (category.goalTarget ?? 0)) return;
    setGoal.mutate([{ categoryId: category.id, goalType: category.goalType, goalTargetMilliunits }]);
  };

  return (
    <td className="px-3 py-2 text-center">
      <div className="flex w-full items-center gap-1">
        <input
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          aria-label={`${category.name} target amount`}
          title="Writes the real YNAB goal for this category"
          className={`border-input bg-background focus:border-primary min-w-0 flex-1 rounded border px-1.5 py-0.5 text-center font-medium tabular-nums text-blue-600 focus:outline-none ${
            setGoal.isError ? "border-destructive" : ""
          }`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={commit}
        />
        {setGoal.isError && (
          <span className="text-destructive text-xs" title="Failed to save to YNAB">
            ⚠
          </span>
        )}
      </div>
    </td>
  );
}

export interface CategoryTotals {
  budgeted: number;
  activity: number;
  balance: number;
  weekly: number;
  monthly: number;
  yearly: number;
  target: number;
}

/** Sums Budgeted/Activity/Balance/Weekly/Monthly/Yearly/Target across a set
 * of (already override-applied) categories — the same math `GoalCategoryTable`
 * uses for its own per-table Total row, factored out so a page combining
 * several groups' categories (e.g. `/schedule`'s "All" tab) can compute one
 * grand total the same way. */
export function computeCategoryTotals(categories: Category[]): CategoryTotals {
  return categories.reduce(
    (acc, category) => {
      const goal = goalPeriodAmounts(category);
      acc.budgeted += category.budgeted;
      acc.activity += category.activity;
      acc.balance += category.balance;
      acc.weekly += goal?.weekly ?? 0;
      acc.monthly += goal?.monthly ?? 0;
      acc.yearly += goal?.yearly ?? 0;
      acc.target += goalTargetTotal(category) ?? 0;
      return acc;
    },
    { budgeted: 0, activity: 0, balance: 0, weekly: 0, monthly: 0, yearly: 0, target: 0 },
  );
}

/** Sums a category list via `computeCategoryTotals` — factored out (rather
 * than every caller inlining the same call) so `GoalCategoryTable` and any
 * page-level summary (e.g. `/schedule`'s "All" tab) stay in sync using the
 * exact same categories the table itself would show. Goal edits now write
 * straight to real YNAB (see `EditableTargetCell`), so `categories` itself
 * is always already the effective, up-to-date set — no local override layer
 * to apply on top of it anymore. */
export function useCategoryTotals(categories: Category[]): {
  effectiveCategories: Category[];
  totals: CategoryTotals;
} {
  const totals = useMemo(() => computeCategoryTotals(categories), [categories]);
  return { effectiveCategories: categories, totals };
}

/** One labeled figure in `CategoryTotalsSummary` — colored the same way its
 * matching table column is (`AmountCell`/`PeriodCell`/`GoalCell`/
 * `PercentCompleteCell`), just as a standalone stat block instead of a
 * table cell. */
function TotalStat({
  label,
  value,
  colorClass,
}: {
  label: string;
  value: string;
  colorClass: string;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
        {label}
      </span>
      <span className={`pl-1 text-[1.1rem] font-semibold tabular-nums ${colorClass}`}>
        {value}
      </span>
    </div>
  );
}

/** A page-level "grand total" row — same figures as `GoalCategoryTable`'s
 * own per-table Total row (Budgeted/Activity/Balance/Weekly/Monthly/Yearly),
 * but combining categories across multiple groups/tables at once. Used above
 * every table on `/schedule`'s "All" tab. Deliberately excludes Target — a
 * grand total across every category's goal target isn't a meaningful figure
 * — while each table's own per-bucket Subtotal row still shows it (see
 * `GoalCategoryTable`). */
export function CategoryTotalsSummary({ categories }: { categories: Category[] }) {
  const { totals } = useCategoryTotals(categories);
  const amountColor = (n: number) => (n < 0 ? "text-destructive" : "text-green-600");

  return (
    <div className="bg-muted flex flex-col gap-2 rounded-lg border p-4">
      <span className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
        Totals
      </span>
      <div className="grid grid-cols-6 gap-4">
        <TotalStat
          label="Assigned"
          value={formatMilliunits(totals.budgeted)}
          colorClass={amountColor(totals.budgeted)}
        />
        <TotalStat
          label="Activity"
          value={formatMilliunits(totals.activity)}
          colorClass={amountColor(totals.activity)}
        />
        <TotalStat
          label="Balance"
          value={formatMilliunits(totals.balance)}
          colorClass={amountColor(totals.balance)}
        />
        <TotalStat
          label="Weekly"
          value={formatMilliunits(totals.weekly)}
          colorClass="text-primary"
        />
        <TotalStat
          label="Monthly"
          value={formatMilliunits(totals.monthly)}
          colorClass="text-primary"
        />
        <TotalStat
          label="Yearly"
          value={formatMilliunits(totals.yearly)}
          colorClass="text-primary"
        />
      </div>
    </div>
  );
}

/** A crossed-out eye — the "hide this row" action button's icon, same shape
 * as the identical local copies in `emergency-section.tsx`/
 * `priority-bars.tsx` (this codebase's established convention for this one
 * small icon — duplicated per file rather than shared). */
function EyeOffIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7Z" />
      <circle cx={12} cy={12} r={3} />
      <line x1={2} y1={2} x2={22} y2={22} />
    </svg>
  );
}

/** The open-eye counterpart to `EyeOffIcon` — the "restore this row" action
 * icon. */
function EyeIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7Z" />
      <circle cx={12} cy={12} r={3} />
    </svg>
  );
}

/** Category table for a single YNAB category group, sub-grouped by goal
 * time frame — shared by every "show one group's categories, with goal
 * weekly/monthly/yearly amounts and due dates" page (currently just
 * `/schedule`). The Target cell itself becomes an inline editable input in
 * Edit Mode (`EditableTargetCell`), which writes straight to the real YNAB
 * goal.
 *
 * `hiddenCategories`/`onHideCategory`/`onUnhideCategory` back a per-category
 * (never per-group) hide/unhide, Edit Mode only. `categories` itself is
 * expected to already exclude anything hidden — the caller owns that
 * filter, since it also has to keep its own page-level grand total in sync
 * (see `/schedule`'s `SchedulePage`); `hiddenCategories` is just the
 * already-hidden ones from this same group, shown as a restore list
 * (Edit Mode only — outside it, hidden categories are simply gone, with no
 * indication anything's been hidden at all). The Hide column itself always
 * renders (an icon in Edit Mode, blank otherwise) rather than
 * appearing/disappearing with Edit Mode, so every section's table keeps the
 * same column widths either way. */
export function GoalCategoryTable({
  categories,
  hiddenCategories,
  onHideCategory,
  onUnhideCategory,
}: {
  categories: Category[];
  hiddenCategories: Category[];
  onHideCategory: (category: Category) => void;
  onUnhideCategory: (category: Category) => void;
}) {
  const { editMode } = useEditMode();
  const { effectiveCategories, totals } = useCategoryTotals(categories);
  const buckets = groupByTimeframe(effectiveCategories);
  const columnCount = 11;

  return (
    <div className="overflow-x-auto rounded-lg border">
      {/* Fixed per-column widths (not just `table-fixed` alone) so every
          section's table — Bills, Subscriptions, Provisions, Reserves, each
          its own separate <table> — lines up to the same column positions,
          instead of each auto-sizing to its own content. */}
      <table className="w-full table-fixed text-sm">
        <thead>
          <tr className="bg-muted text-muted-foreground border-b text-left text-xs font-medium tracking-wide uppercase">
            <th className="w-[19%] px-3 py-2">Category</th>
            <th className="w-[8%] px-3 py-2 text-center">Target</th>
            <th className="w-[19%] px-3 py-2 text-center">Schedule</th>
            <th className="w-[7%] px-3 py-2 text-center">Assigned</th>
            <th className="w-[7%] px-3 py-2 text-center">Activity</th>
            <th className="w-[7%] px-3 py-2 text-center">Balance</th>
            <th className="w-[8%] px-3 py-2 text-center">% Complete</th>
            <th className="w-[7%] px-3 py-2 text-center">Weekly</th>
            <th className="w-[7%] px-3 py-2 text-center">Monthly</th>
            <th className="w-[7%] px-3 py-2 text-center">Yearly</th>
            <th className="w-[4%] px-3 py-2 text-center"></th>
          </tr>
        </thead>
        {buckets.map((bucket) => {
          // Only worth a subtotal when the table actually has more than one
          // sub-group (bucket) to distinguish — with just one bucket, a
          // subtotal would just repeat the table's own Total row below. Same
          // for a single-row bucket: it would just repeat that row.
          const bucketTotals =
            buckets.length > 1 && bucket.categories.length > 1
              ? computeCategoryTotals(bucket.categories)
              : null;
          return (
            <tbody key={bucket.label}>
              <tr className="bg-muted/50 border-b">
                <td
                  colSpan={columnCount}
                  className="text-muted-foreground px-3 py-1.5 text-xs font-semibold tracking-wide uppercase"
                >
                  {bucket.label}
                </td>
              </tr>
              {bucket.categories.map((category) => {
                const goal = goalPeriodAmounts(category);
                const target = goalTargetTotal(category);
                // Prefer YNAB's own computed percentage over a local
                // balance/target ratio — `category.balance` isn't the same
                // thing as "progress toward the goal" for a by-date goal
                // tied to a payoff account (see `goalTargetTotal`), but
                // `goalPercentageComplete` is already correct for every
                // goal shape YNAB reports one for.
                const percentComplete =
                  category.goalPercentageComplete != null
                    ? category.goalPercentageComplete / 100
                    : null;
                return (
                  <tr key={category.id} className="border-b last:border-0">
                    <td className="px-3 py-2">{category.name}</td>
                    {editMode ? (
                      <EditableTargetCell category={category} />
                    ) : (
                      <GoalCell>{target ? formatMilliunits(target) : "—"}</GoalCell>
                    )}
                    <td className="text-muted-foreground px-3 py-2 text-center">
                      {category.goalType ? scheduleLabel(category) : "—"}
                    </td>
                    <AmountCell value={category.budgeted} />
                    <AmountCell value={category.activity} />
                    <AmountCell value={category.balance} />
                    <PercentCompleteCell ratio={percentComplete} />
                    <PeriodCell>{goal ? formatMilliunits(goal.weekly) : "—"}</PeriodCell>
                    <PeriodCell>{goal ? formatMilliunits(goal.monthly) : "—"}</PeriodCell>
                    <PeriodCell>{goal ? formatMilliunits(goal.yearly) : "—"}</PeriodCell>
                    <td className="px-3 py-2 text-center">
                      {editMode && (
                        <button
                          type="button"
                          onClick={() => onHideCategory(category)}
                          className="text-muted-foreground hover:text-foreground inline-flex items-center justify-center rounded-sm p-1"
                          title={`Hide ${category.name} from this table`}
                          aria-label={`Hide ${category.name} from this table`}
                        >
                          <EyeOffIcon className="size-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {bucketTotals && (
                <tr className="bg-muted/30 border-b font-semibold">
                  <td className="px-3 py-2">Subtotal</td>
                  <GoalCell>{formatMilliunits(bucketTotals.target)}</GoalCell>
                  <td className="px-3 py-2" />
                  <AmountCell value={bucketTotals.budgeted} />
                  <AmountCell value={bucketTotals.activity} />
                  <AmountCell value={bucketTotals.balance} />
                  <td className="px-3 py-2" />
                  <PeriodCell>{formatMilliunits(bucketTotals.weekly)}</PeriodCell>
                  <PeriodCell>{formatMilliunits(bucketTotals.monthly)}</PeriodCell>
                  <PeriodCell>{formatMilliunits(bucketTotals.yearly)}</PeriodCell>
                  <td className="px-3 py-2" />
                </tr>
              )}
            </tbody>
          );
        })}
        <tfoot>
          <tr className="bg-muted border-t font-semibold">
            <td className="px-3 py-2">Total</td>
            {/* Target deliberately left blank here — a grand total across
                every category's goal target isn't a meaningful figure; the
                per-bucket Subtotal row above still shows it. */}
            <td className="px-3 py-2" />
            <td className="px-3 py-2" />
            <AmountCell value={totals.budgeted} />
            <AmountCell value={totals.activity} />
            <AmountCell value={totals.balance} />
            <td className="px-3 py-2" />
            <PeriodCell>{formatMilliunits(totals.weekly)}</PeriodCell>
            <PeriodCell>{formatMilliunits(totals.monthly)}</PeriodCell>
            <PeriodCell>{formatMilliunits(totals.yearly)}</PeriodCell>
            <td className="px-3 py-2" />
          </tr>
        </tfoot>
      </table>
      {editMode && hiddenCategories.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-t p-3 text-xs">
          <span className="text-muted-foreground">Hidden:</span>
          {hiddenCategories.map((category) => (
            <button
              key={category.id}
              type="button"
              onClick={() => onUnhideCategory(category)}
              className="hover:bg-muted inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5"
              title={`Show ${category.name} again`}
              aria-label={`Show ${category.name} again`}
            >
              {category.name}
              <EyeIcon className="size-3" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
