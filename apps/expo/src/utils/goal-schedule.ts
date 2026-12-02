import type { RouterOutputs } from "@coinsorter/api";

/**
 * Pure goal/schedule math for the Schedule tab — a local copy of the
 * matching helpers in the web app's
 * `apps/web/src/app/(app)/_components/goal-category-table.tsx` (that file is
 * a `"use client"` module pulling in web-only hooks, so it can't be imported
 * here; same convention as the other mobile ports of web logic). Read-only:
 * no Edit Mode, no what-if Budget adjustments (an in-memory web-only store),
 * nothing here ever writes to YNAB.
 */

type Snapshot = NonNullable<RouterOutputs["distribution"]["categories"]["list"]>;
export type CategoryGroup = Snapshot["categoryGroups"][number];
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

function ordinal(day: number): string {
  if (day % 10 === 1 && day % 100 !== 11) return `${day}st`;
  if (day % 10 === 2 && day % 100 !== 12) return `${day}nd`;
  if (day % 10 === 3 && day % 100 !== 13) return `${day}rd`;
  return `${day}th`;
}

/** Parsed by hand (not `Date`) to dodge local-timezone-vs-UTC off-by-one-day bugs. */
function formatGoalDate(dateStr: string): string {
  const [year, month, day] = dateStr.split("-");
  return `${Number(month)}/${Number(day)}/${year}`;
}

function goalPeriodMonths(
  cadence: number | null,
  frequency: number | null,
): number | null {
  const freq = frequency ?? 1;
  switch (cadence) {
    case 1:
      return freq;
    case 13:
      return freq * 12;
    case 14:
      return 24;
    default:
      return cadence != null && cadence >= 3 && cadence <= 12
        ? cadence - 1
        : null;
  }
}

/** Rolls a stale recurring due date forward, period by period, until it
 * lands on or after today. One-time goals pass through unchanged. */
function nextGoalTargetMonth(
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

function majorTimeframe(category: Category): string {
  switch (category.goalType) {
    case "TBD":
      return "By target date";
    case "TB":
      return "Ongoing balance target";
    case "MF":
    case "NEED":
    case "DEBT": {
      const label = cadenceLabel(
        category.goalCadence ?? 0,
        category.goalCadenceFrequency,
      );
      if (label) return label;
      return category.goalTargetMonth
        ? "By target date"
        : "No recurring schedule";
    }
    default:
      return "No goal";
  }
}

function ordinalDayOfMonth(dateStr: string): string {
  const [, month, day] = dateStr.split("-").map(Number);
  return `${ordinal(day ?? 0)} of ${MONTH_NAMES[(month ?? 1) - 1]}`;
}

function everyMonthsPrefix(cadence: number, frequency: number): string {
  if (cadence >= 3 && cadence <= 12) return `Every ${cadence - 1} Months`;
  return `Every ${frequency} Months`;
}

/** Frequency and target date combined into one human phrase — e.g. "3rd of
 * Every Month", "Every Friday", "11th of Every May", "By 11/1/2008". */
export function scheduleLabel(category: Category): string {
  switch (category.goalType) {
    case "TBD":
      return category.goalTargetMonth
        ? `By ${formatGoalDate(category.goalTargetMonth)}`
        : "—";
    case "TB":
      return "—";
    case "MF":
    case "NEED":
    case "DEBT": {
      const cadence = category.goalCadence ?? 0;
      const frequency = category.goalCadenceFrequency ?? 1;
      if (cadence === 0) {
        return category.goalTargetMonth
          ? `By ${formatGoalDate(category.goalTargetMonth)}`
          : "—";
      }
      if (cadence === 2) {
        const day =
          category.goalDay != null ? WEEKDAY_NAMES[category.goalDay] : null;
        if (frequency <= 1) return day ? `Every ${day}` : "Weekly";
        return day
          ? `Every ${frequency} Weeks on ${day}`
          : `Every ${frequency} Weeks`;
      }
      if (cadence === 1 && frequency <= 1) {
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
        ? formatGoalDate(
            nextGoalTargetMonth(category.goalTargetMonth, cadence, frequency),
          )
        : null;
      return date ? `${prefix} on ${date}` : prefix;
    }
    default:
      return "—";
  }
}

function goalCycleDays(category: Category): number | null {
  if (
    category.goalType !== "MF" &&
    category.goalType !== "NEED" &&
    category.goalType !== "DEBT"
  ) {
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

function timeframeRank(category: Category): number {
  const days = goalCycleDays(category);
  if (days != null) return days;
  if (category.goalType === "TBD" || category.goalTargetMonth)
    return Number.MAX_SAFE_INTEGER - 2;
  if (category.goalType === "TB") return Number.MAX_SAFE_INTEGER - 1;
  return Number.MAX_SAFE_INTEGER;
}

function daysUntil(dateStr: string): number | null {
  const [year, month, day] = dateStr.split("-").map(Number);
  if (!year || !month || !day) return null;
  const target = new Date(year, month - 1, day).getTime();
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  return (target - startOfToday) / 86_400_000;
}

/** The category's real total goal amount — `goalTarget`, or, for a by-date
 * goal tied to a payoff account (where YNAB reports `goalTarget: 0`),
 * `goalOverallFunded + goalOverallLeft`. */
export function goalTargetTotal(category: Category): number | null {
  if (category.goalTarget) return category.goalTarget;
  if (category.goalOverallFunded != null && category.goalOverallLeft != null) {
    const total = category.goalOverallFunded + category.goalOverallLeft;
    return total > 0 ? total : null;
  }
  return null;
}

export interface PeriodAmounts {
  weekly: number;
  monthly: number;
  yearly: number;
}

/** The goal amortized into weekly/monthly/yearly equivalents — null when
 * there's no goal, no date (TB), or a by-date goal that's overdue/funded. */
export function goalPeriodAmounts(category: Category): PeriodAmounts | null {
  const cycleDays = goalCycleDays(category);
  if (cycleDays != null && category.goalTarget) {
    const perDay = category.goalTarget / cycleDays;
    return {
      weekly: perDay * 7,
      monthly: perDay * 30.44,
      yearly: perDay * 365.25,
    };
  }

  if (category.goalTargetMonth) {
    const remaining = category.goalOverallLeft ?? category.goalTarget ?? 0;
    const days = daysUntil(category.goalTargetMonth);
    if (remaining <= 0 || days == null || days <= 0) return null;
    const perDay = remaining / days;
    return {
      weekly: perDay * 7,
      monthly: perDay * 30.44,
      yearly: perDay * 365.25,
    };
  }

  return null;
}

export interface Bucket {
  label: string;
  categories: Category[];
}

/** Groups categories by goal time frame, shortest cycle first; within a
 * bucket, largest Target first then name. */
export function groupByTimeframe(categories: Category[]): Bucket[] {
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
        const diff = (goalTargetTotal(b) ?? 0) - (goalTargetTotal(a) ?? 0);
        return diff !== 0 ? diff : a.name.localeCompare(b.name);
      }),
      rank: Math.min(...members.map(timeframeRank)),
    }))
    .sort((a, b) => a.rank - b.rank);
}

export interface Totals extends PeriodAmounts {
  target: number;
}

export function computeTotals(categories: Category[]): Totals {
  return categories.reduce<Totals>(
    (acc, category) => {
      const goal = goalPeriodAmounts(category);
      acc.weekly += goal?.weekly ?? 0;
      acc.monthly += goal?.monthly ?? 0;
      acc.yearly += goal?.yearly ?? 0;
      acc.target += goalTargetTotal(category) ?? 0;
      return acc;
    },
    { weekly: 0, monthly: 0, yearly: 0, target: 0 },
  );
}

function monthlyFor(category: Category): number | null {
  return goalPeriodAmounts(category)?.monthly ?? null;
}

/** Swaps the "Funds" group's goals for computed ones — each Funds category's
 * goal becomes the sum of its wired Spending categories' monthly goals
 * (times `scalar`, the Overage Multiplier), same as the web Schedule page.
 * Read-only; never written back to YNAB. */
export function withComputedFundsGoals(
  categoryGroups: CategoryGroup[],
  wires: { savingsCategoryId: string; spendingCategoryId: string }[] | undefined,
  scalar = 1,
): CategoryGroup[] {
  const spendingById = new Map(
    (
      categoryGroups.find((g) => !g.hidden && g.name === "Spending")
        ?.categories ?? []
    ).map((c) => [c.id, c] as const),
  );
  const monthlyByFundsId = new Map<string, number>();
  for (const w of wires ?? []) {
    const spending = spendingById.get(w.spendingCategoryId);
    const monthly = spending ? monthlyFor(spending) : null;
    if (monthly == null) continue;
    monthlyByFundsId.set(
      w.savingsCategoryId,
      (monthlyByFundsId.get(w.savingsCategoryId) ?? 0) + monthly,
    );
  }
  if (monthlyByFundsId.size === 0) return categoryGroups;
  return categoryGroups.map((group) => {
    if (group.name !== "Funds") return group;
    return {
      ...group,
      categories: group.categories.map((c) => {
        const monthly = monthlyByFundsId.get(c.id);
        if (monthly == null) return c;
        return {
          ...c,
          goalType: "NEED" as const,
          goalCadence: 1,
          goalCadenceFrequency: 1,
          goalDay: null,
          goalTargetMonth: null,
          goalTarget: Math.round(monthly * scalar),
          goalUnderFunded: 1,
          goalOverallLeft: null,
        };
      }),
    };
  });
}
