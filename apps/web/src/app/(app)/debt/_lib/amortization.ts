/**
 * Pure debt-payoff math — no React, no I/O. Dollars throughout (this
 * feature's inputs are plain user-typed dollar amounts, not YNAB
 * milliunits). Adapted from `mortgage/_lib/amortization.ts`, trimmed of
 * PMI/LTV specifics, plus an explicit `neverPaysOff` flag: unlike a
 * mortgage's scheduled P&I payment (which always covers its own interest by
 * construction), a debt's minimum payment covering less than its own
 * monthly interest is an ordinary case here (e.g. a 25-30% APR store card
 * with a small fixed minimum), so silently truncating at `MAX_MONTHS` isn't
 * good enough — the UI needs to be able to say "this never pays off."
 */

/** Safety cap so a pathological input can't loop forever. */
const MAX_MONTHS = 100 * 12;
const EPS = 0.005;

export interface DebtAmortizationInput {
  currentBalance: number;
  annualRatePercent: number;
  minimumPayment: number;
  /** Extra principal paid every month on top of the minimum. */
  extraMonthlyPayment: number;
}

export interface PayoffPoint {
  /** Months from today. */
  month: number;
  balance: number;
}

export interface PayoffResult {
  points: PayoffPoint[];
  /** Months until balance reaches $0 — equals MAX_MONTHS when `neverPaysOff`. */
  payoffMonths: number;
  totalInterest: number;
  /** True when the payment never covers its own interest — balance never
   * reaches $0 within the MAX_MONTHS simulation window. */
  neverPaysOff: boolean;
}

/** Level-payment formula, same as mortgage's. `monthlyRate` of 0 falls back
 * to a straight-line payoff. */
export function computeMonthlyPayment(
  balance: number,
  monthlyRate: number,
  months: number,
): number {
  if (months <= 0 || balance <= 0) return 0;
  if (monthlyRate === 0) return balance / months;
  return (balance * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -months));
}

/** The constant monthly payment that would pay `balance` off in exactly
 * `targetMonths`, minus the already-scheduled payment. */
export function extraPaymentForTargetPayoff(
  balance: number,
  monthlyRate: number,
  scheduledMonths: number,
  targetMonths: number,
): number {
  const scheduled = computeMonthlyPayment(balance, monthlyRate, scheduledMonths);
  const required = computeMonthlyPayment(balance, monthlyRate, targetMonths);
  return Math.max(0, required - scheduled);
}

/**
 * Single-debt payoff simulation. `balance = max(0, balance + interest -
 * payment)` (rather than mortgage's `principalPaid = max(0, payment -
 * interest)`) deliberately lets the balance grow when the payment doesn't
 * cover interest — true negative amortization, not just a flat stall.
 */
export function simulateDebtPayoff(input: DebtAmortizationInput): PayoffResult {
  const monthlyRate = input.annualRatePercent / 100 / 12;
  const payment = input.minimumPayment + input.extraMonthlyPayment;

  const points: PayoffPoint[] = [{ month: 0, balance: input.currentBalance }];
  let balance = input.currentBalance;
  let totalInterest = 0;
  let month = 0;

  while (balance > EPS && month < MAX_MONTHS) {
    month++;
    const interest = balance * monthlyRate;
    totalInterest += interest;
    balance = Math.max(0, balance + interest - payment);
    points.push({ month, balance });
  }

  return {
    points,
    payoffMonths: month,
    totalInterest,
    neverPaysOff: month >= MAX_MONTHS && balance > EPS,
  };
}

export function monthsToYearsLabel(months: number): string {
  const years = Math.floor(months / 12);
  const remMonths = months % 12;
  if (years === 0) return `${remMonths} mo`;
  if (remMonths === 0) return `${years} yr`;
  return `${years} yr ${remMonths} mo`;
}

export function monthsFromNowDate(months: number): Date {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  return d;
}

// ---------------------------------------------------------------------------
// Multi-debt snowball/avalanche planner — new logic, no mortgage equivalent
// (a mortgage page only ever deals with one debt).
// ---------------------------------------------------------------------------

export type DebtStrategy = "avalanche" | "snowball";

export interface DebtSnapshot {
  id: string;
  name: string;
  balance: number;
  annualRatePercent: number;
  minimumPayment: number;
}

/** Avalanche = highest APR first; snowball = lowest balance first. Ties
 * broken by `id` so ordering (and the UI's payoff-order table) is stable
 * across renders. */
export function orderDebts(debts: DebtSnapshot[], strategy: DebtStrategy): DebtSnapshot[] {
  return [...debts].sort((a, b) => {
    const primary =
      strategy === "avalanche"
        ? b.annualRatePercent - a.annualRatePercent
        : a.balance - b.balance;
    return primary !== 0 ? primary : a.id.localeCompare(b.id);
  });
}

export interface MultiDebtPayoffResult {
  order: DebtSnapshot[];
  payoffMonths: number;
  totalInterest: number;
  neverPaysOff: boolean;
  /** Null while still unpaid at the end of the simulation (only possible
   * alongside `neverPaysOff`). */
  payoffMonthById: Map<string, number | null>;
  timeline: { month: number; balances: Record<string, number> }[];
}

/**
 * Simulates paying every debt's minimum each month, cascading `extraMonthlyBudget`
 * plus any already-freed minimums (from debts already paid off) to whichever
 * still-open debt is highest priority per `strategy`. The tricky part mortgage's
 * single-debt simulator never had to handle: when a debt's minimum payment
 * exceeds what it still owes, or the cascade pays it off outright, the
 * leftover/overshoot rolls into the SAME month's payment to the next
 * priority debt — not next month — so the snowball/avalanche's acceleration
 * is modeled accurately.
 *
 * `minimumPayment` is treated as a fixed dollar figure, not a live
 * percent-of-balance like real card minimums (which shrink as the balance
 * does) — real-world payoff will typically be somewhat faster than this
 * simulates.
 */
/** Per-debt running state for `simulateMultiDebtPayoff` — plain mutable
 * objects held in an array (in priority order), not an id-keyed Map/Record,
 * so every phase below mutates the SAME objects it iterates directly rather
 * than looking values back up by id (which under this repo's
 * `noUncheckedIndexedAccess` would need a non-null assertion at every
 * lookup). */
interface DebtRunState {
  id: string;
  monthlyRate: number;
  minimumPayment: number;
  balance: number;
  payoffMonth: number | null;
}

function snapshotBalances(states: DebtRunState[]): Record<string, number> {
  return Object.fromEntries(states.map((s) => [s.id, s.balance]));
}

export function simulateMultiDebtPayoff(
  debts: DebtSnapshot[],
  strategy: DebtStrategy,
  extraMonthlyBudget: number,
): MultiDebtPayoffResult {
  const order = orderDebts(debts, strategy);
  const states: DebtRunState[] = order.map((d) => ({
    id: d.id,
    monthlyRate: d.annualRatePercent / 100 / 12,
    minimumPayment: d.minimumPayment,
    balance: d.balance,
    payoffMonth: null,
  }));

  if (states.every((s) => s.balance <= EPS)) {
    for (const s of states) s.payoffMonth = 0;
    return {
      order,
      payoffMonths: 0,
      totalInterest: 0,
      neverPaysOff: false,
      payoffMonthById: new Map(states.map((s) => [s.id, s.payoffMonth])),
      timeline: [{ month: 0, balances: snapshotBalances(states) }],
    };
  }

  let month = 0;
  let totalInterest = 0;
  const timeline = [{ month: 0, balances: snapshotBalances(states) }];

  while (month < MAX_MONTHS && states.some((s) => s.balance > EPS)) {
    month++;

    // 1. accrue interest on every still-open debt
    for (const s of states) {
      if (s.balance <= EPS) continue;
      const interest = s.balance * s.monthlyRate;
      totalInterest += interest;
      s.balance += interest;
    }

    // 2. this month's extra pool = the knob + every already-closed debt's
    //    now-permanently-freed minimum
    let pool = extraMonthlyBudget;
    for (const s of states) if (s.balance <= EPS) pool += s.minimumPayment;

    // 3. pay minimums on open debts; a minimum bigger than what's left
    //    over-pays that debt — the unused remainder joins the SAME month's
    //    pool (the same-month overflow cascade).
    for (const s of states) {
      if (s.balance <= EPS) continue;
      const due = s.minimumPayment;
      const pay = Math.min(s.balance, due);
      s.balance -= pay;
      if (due > pay) pool += due - pay;
      if (s.balance <= EPS && s.payoffMonth == null) s.payoffMonth = month;
    }

    // 4. cascade the pool to the highest-priority still-open debt, then the
    //    next, etc., all within this same month
    for (const s of states) {
      if (pool <= EPS) break;
      if (s.balance <= EPS) continue;
      const pay = Math.min(s.balance, pool);
      s.balance -= pay;
      pool -= pay;
      if (s.balance <= EPS && s.payoffMonth == null) s.payoffMonth = month;
    }

    timeline.push({ month, balances: snapshotBalances(states) });
  }

  const payoffMonthById = new Map(states.map((s) => [s.id, s.payoffMonth]));
  const neverPaysOff = month >= MAX_MONTHS && states.some((s) => s.balance > EPS);
  return { order, payoffMonths: month, totalInterest, neverPaysOff, payoffMonthById, timeline };
}

/** Collapses a multi-debt result's per-debt timeline into one combined
 * balance-over-time series, so `PayoffChart`/`PayoffSummary` (built for a
 * single `PayoffResult`) can render the portfolio as one line. */
export function combinedSeries(result: MultiDebtPayoffResult): PayoffResult {
  return {
    points: result.timeline.map((t) => ({
      month: t.month,
      balance: Object.values(t.balances).reduce((sum, b) => sum + b, 0),
    })),
    payoffMonths: result.payoffMonths,
    totalInterest: result.totalInterest,
    neverPaysOff: result.neverPaysOff,
  };
}
