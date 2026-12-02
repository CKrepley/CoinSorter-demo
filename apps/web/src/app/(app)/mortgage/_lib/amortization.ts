/**
 * Pure mortgage-payoff math — no React, no I/O. Dollars throughout (this
 * page's inputs are plain user-typed dollar amounts, not YNAB milliunits).
 */

export interface AmortizationInput {
  currentBalance: number;
  /** Original loan amount at origination — used only for the LTV/PMI-removal calc. */
  originalLoanAmount: number;
  annualRatePercent: number;
  remainingYears: number;
  /** Extra principal paid every month on top of the scheduled payment. */
  extraMonthlyPayment: number;
  monthlyPmi: number;
  /** LTV% (balance / originalLoanAmount) at which PMI stops. Null = PMI never auto-removed. */
  pmiRemovalLtvPercent: number | null;
}

export interface AmortizationPoint {
  /** Months from today. */
  month: number;
  balance: number;
  cumulativeInterest: number;
  cumulativePmi: number;
}

export interface AmortizationResult {
  points: AmortizationPoint[];
  /** Months until balance reaches $0. */
  payoffMonths: number;
  totalInterest: number;
  totalPmi: number;
  /** The fixed scheduled payment (principal + interest) computed from the original inputs — same every month regardless of extra payment. */
  scheduledPayment: number;
  /** First month PMI is no longer charged, or null if it never drops within the simulation. */
  pmiDroppedAtMonth: number | null;
}

/** Safety cap so a pathological input (e.g. rate so high the loan never amortizes) can't loop forever. */
const MAX_MONTHS = 100 * 12;

/** Level-payment amortization formula. `monthlyRate` of 0 falls back to a straight-line payoff. */
export function computeMonthlyPayment(
  balance: number,
  monthlyRate: number,
  months: number,
): number {
  if (months <= 0 || balance <= 0) return 0;
  if (monthlyRate === 0) return balance / months;
  return (balance * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -months));
}

/**
 * The constant monthly payment that would pay `balance` off in exactly
 * `targetMonths`, minus the already-scheduled payment — i.e. how much extra
 * per month reaching that target actually requires.
 */
export function extraPaymentForTargetPayoff(
  balance: number,
  monthlyRate: number,
  scheduledMonths: number,
  targetMonths: number,
): number {
  const scheduled = computeMonthlyPayment(
    balance,
    monthlyRate,
    scheduledMonths,
  );
  const required = computeMonthlyPayment(balance, monthlyRate, targetMonths);
  return Math.max(0, required - scheduled);
}

export function simulateAmortization(
  input: AmortizationInput,
): AmortizationResult {
  const monthlyRate = input.annualRatePercent / 100 / 12;
  const scheduledMonths = Math.max(1, Math.round(input.remainingYears * 12));
  const scheduledPayment = computeMonthlyPayment(
    input.currentBalance,
    monthlyRate,
    scheduledMonths,
  );

  const points: AmortizationPoint[] = [
    {
      month: 0,
      balance: input.currentBalance,
      cumulativeInterest: 0,
      cumulativePmi: 0,
    },
  ];
  let balance = input.currentBalance;
  let cumulativeInterest = 0;
  let cumulativePmi = 0;
  let pmiDroppedAtMonth: number | null = null;
  let month = 0;

  while (balance > 0.005 && month < MAX_MONTHS) {
    month += 1;
    const interest = balance * monthlyRate;
    const totalPayment = scheduledPayment + input.extraMonthlyPayment;
    const principalPaid = Math.min(
      balance,
      Math.max(0, totalPayment - interest),
    );
    balance = Math.max(0, balance - principalPaid);
    cumulativeInterest += interest;

    const ltvPercent =
      input.originalLoanAmount > 0
        ? (balance / input.originalLoanAmount) * 100
        : 0;
    const pmiActive =
      input.monthlyPmi > 0 &&
      (input.pmiRemovalLtvPercent == null ||
        ltvPercent > input.pmiRemovalLtvPercent);
    if (pmiActive) {
      cumulativePmi += input.monthlyPmi;
    } else if (pmiDroppedAtMonth == null && input.monthlyPmi > 0) {
      pmiDroppedAtMonth = month;
    }

    points.push({ month, balance, cumulativeInterest, cumulativePmi });
  }

  return {
    points,
    payoffMonths: month,
    totalInterest: cumulativeInterest,
    totalPmi: cumulativePmi,
    scheduledPayment,
    pmiDroppedAtMonth,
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
