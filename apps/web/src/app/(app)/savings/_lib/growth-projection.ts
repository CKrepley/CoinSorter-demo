/**
 * Pure future-value math for the Savings growth calculator. No React, no
 * network calls — every input is a plain dollar/percent number the user
 * typed in, not a YNAB milliunit amount.
 */

export const FREQUENCY_OPTIONS = [
  "daily",
  "weekly",
  "biweekly",
  "monthly",
  "quarterly",
  "annually",
] as const;

export type Frequency = (typeof FREQUENCY_OPTIONS)[number];

const PERIODS_PER_YEAR: Record<Frequency, number> = {
  daily: 365,
  weekly: 52,
  biweekly: 26,
  monthly: 12,
  quarterly: 4,
  annually: 1,
};

export interface GrowthInputs {
  /** Starting balance (P), in dollars. */
  principal: number;
  /** Recurring contribution amount (C), in dollars per `contributionFrequency` period. */
  contribution: number;
  contributionFrequency: Frequency;
  /** Projection length (t), in years. */
  timeHorizonYears: number;
  compoundingFrequency: Frequency;
  /** Annual rate of return (r), as a percent, e.g. 7 for 7%. */
  rateOfReturnPercent: number;
  /** Annual inflation rate (i), as a percent. Defaults to 0. */
  inflationRatePercent: number;
  /** Annual expense ratio / fees (f), as a percent. Defaults to 0. */
  expenseRatioPercent: number;
}

export interface FutureValueResult {
  nominalFutureValue: number;
  realFutureValue: number;
  totalContributed: number;
  interestEarned: number;
}

export interface TimelineRow extends FutureValueResult {
  years: number;
  principalPlusContributed: number;
}

/**
 * Future Value at a given horizon:
 *   FV = P(1 + r/n)^(nt) + C * [(1 + r/n)^(nt) - 1] / (r/n)
 *
 * `r` is the fee-adjusted net rate (rateOfReturn - expenseRatio). Real
 * (inflation-adjusted) value deflates the nominal result by (1+i)^t rather
 * than folding inflation into the per-period compounding rate — the
 * simpler, more standard "today's purchasing power" treatment.
 *
 * When `contributionFrequency` differs from `compoundingFrequency`, the
 * annual contribution total is prorated evenly across compounding periods
 * (`annualContribution / n`) rather than solved as a true mixed-frequency
 * annuity — a documented simplification, not an exact solve.
 */
export function calculateFutureValue(
  inputs: GrowthInputs,
  years: number,
): FutureValueResult {
  const n = PERIODS_PER_YEAR[inputs.compoundingFrequency];
  const annualContribution =
    inputs.contribution * PERIODS_PER_YEAR[inputs.contributionFrequency];
  const contributionPerPeriod = annualContribution / n;

  const netAnnualRate =
    (inputs.rateOfReturnPercent - inputs.expenseRatioPercent) / 100;
  const periodicRate = netAnnualRate / n;
  const totalPeriods = n * years;

  const growth = Math.pow(1 + periodicRate, totalPeriods);
  const principalComponent = inputs.principal * growth;
  const contributionComponent =
    periodicRate === 0
      ? contributionPerPeriod * totalPeriods
      : contributionPerPeriod * ((growth - 1) / periodicRate);

  const nominalFutureValue = principalComponent + contributionComponent;
  const totalContributed = annualContribution * years;
  const interestEarned = nominalFutureValue - inputs.principal - totalContributed;

  const inflationRate = inputs.inflationRatePercent / 100;
  const realFutureValue = nominalFutureValue / Math.pow(1 + inflationRate, years);

  return { nominalFutureValue, realFutureValue, totalContributed, interestEarned };
}

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

/** Plain dollar formatting for user-typed amounts — not milliunit-based, so
 * `formatMilliunits` (goal-category-table.tsx) doesn't apply here. */
export function formatDollars(amount: number): string {
  return currencyFormatter.format(amount);
}

const CANDIDATE_HORIZON_YEARS = [1, 3, 5, 10, 15, 20, 25, 30];

/**
 * Projects the future value at a fixed set of checkpoint horizons (1, 3, 5,
 * 10, 15, 20, 25, 30 years), capped at the user's own `timeHorizonYears` —
 * which is always included as the final row even if it doesn't land on one
 * of the standard checkpoints.
 */
export function projectTimeline(inputs: GrowthInputs): TimelineRow[] {
  const horizons = CANDIDATE_HORIZON_YEARS.filter(
    (years) => years <= inputs.timeHorizonYears,
  );
  if (horizons[horizons.length - 1] !== inputs.timeHorizonYears) {
    horizons.push(inputs.timeHorizonYears);
  }

  return horizons.map((years) => {
    const result = calculateFutureValue(inputs, years);
    return {
      years,
      principalPlusContributed: inputs.principal + result.totalContributed,
      ...result,
    };
  });
}
