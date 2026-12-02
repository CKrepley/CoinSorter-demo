/**
 * Pure retirement-calculator math (whole DOLLARS throughout — callers convert
 * the YNAB milliunit balance first). Monthly compounding. No React, no I/O.
 *
 * The model is deliberately simple and standard:
 *   - Accumulation: today's balance grows at the expected annual return
 *     (compounded monthly) while a fixed monthly contribution is added at the
 *     end of every month, until retirement.
 *   - Target: the desired yearly income (today's dollars) minus other income
 *     (Social Security, pension), inflated to the retirement date, divided by
 *     the safe-withdrawal rate -> the nest egg needed at retirement.
 *   - "On track" = projected balance >= nest egg needed.
 * It ignores taxes, fees, sequence-of-returns risk and contribution growth.
 */

export interface RetirementInputs {
  /** Current Retirement balance, dollars. */
  balance: number;
  currentAge: number;
  retirementAge: number;
  /** Dollars added every month. */
  monthlyContribution: number;
  expectedReturnPercent: number;
  inflationPercent: number;
  /** Desired yearly income in retirement, today's dollars. */
  desiredAnnualIncome: number;
  /** Other yearly income in retirement (Social Security etc.), today's dollars. */
  otherAnnualIncome: number;
  /** Safe-withdrawal rate, percent of the nest egg per year. */
  withdrawalRatePercent: number;
}

export type RetirementResult =
  | { valid: false; reason: string }
  | {
      valid: true;
      yearsToRetire: number;
      /** Multiplier from today's dollars to retirement-date dollars. */
      inflationFactor: number;
      /** Projected balance at retirement, nominal (retirement-date) dollars. */
      projectedBalance: number;
      /** Same, deflated to today's dollars. */
      projectedBalanceToday: number;
      /** Yearly income needed from savings at retirement, nominal dollars. */
      neededAnnualIncomeFuture: number;
      /** Nest egg needed at retirement, nominal dollars. */
      nestEggNeeded: number;
      nestEggNeededToday: number;
      /** projectedBalance - nestEggNeeded; negative = shortfall. */
      gap: number;
      /** projectedBalance / nestEggNeeded (1 = exactly funded); null if nothing is needed. */
      fundedRatio: number | null;
      onTrack: boolean;
      /** Yearly income (today's dollars) the projected balance supports at the withdrawal rate, plus other income. */
      sustainableIncomeToday: number;
      /** Monthly contribution needed to hit the target; null when nothing is needed or no time is left to save. */
      requiredMonthly: number | null;
      /** max(0, requiredMonthly - current contribution). */
      extraMonthlyNeeded: number;
    };

/** Balance after `years` of monthly-compounded growth plus monthly contributions. */
export function balanceAfterYears(
  balance: number,
  monthlyContribution: number,
  annualReturnPercent: number,
  years: number,
): number {
  const months = Math.round(years * 12);
  if (months <= 0) return balance;
  const r = annualReturnPercent / 100 / 12;
  if (r === 0) return balance + monthlyContribution * months;
  const growth = Math.pow(1 + r, months);
  return balance * growth + (monthlyContribution * (growth - 1)) / r;
}

export function calculateRetirement(i: RetirementInputs): RetirementResult {
  if (!(i.retirementAge > i.currentAge)) {
    return {
      valid: false,
      reason: "Retirement age must be after your current age.",
    };
  }
  if (!(i.withdrawalRatePercent > 0)) {
    return { valid: false, reason: "Withdrawal rate must be above 0%." };
  }

  const yearsToRetire = i.retirementAge - i.currentAge;
  const months = Math.round(yearsToRetire * 12);
  const inflationFactor = Math.pow(1 + i.inflationPercent / 100, yearsToRetire);

  const projectedBalance = balanceAfterYears(
    i.balance,
    i.monthlyContribution,
    i.expectedReturnPercent,
    yearsToRetire,
  );

  const neededAnnualIncomeFuture =
    Math.max(0, i.desiredAnnualIncome - i.otherAnnualIncome) * inflationFactor;
  const nestEggNeeded = neededAnnualIncomeFuture / (i.withdrawalRatePercent / 100);

  const gap = projectedBalance - nestEggNeeded;
  const onTrack = gap >= 0;

  // Contribution that would hit the target exactly: solve
  //   balance*g + C*(g-1)/r = nestEgg  for C.
  let requiredMonthly: number | null = null;
  if (nestEggNeeded > 0 && months > 0) {
    const r = i.expectedReturnPercent / 100 / 12;
    const growth = r === 0 ? 1 : Math.pow(1 + r, months);
    const fromBalance = i.balance * growth;
    const remaining = nestEggNeeded - fromBalance;
    requiredMonthly =
      remaining <= 0
        ? 0
        : r === 0
          ? remaining / months
          : (remaining * r) / (growth - 1);
  }

  return {
    valid: true,
    yearsToRetire,
    inflationFactor,
    projectedBalance,
    projectedBalanceToday: projectedBalance / inflationFactor,
    neededAnnualIncomeFuture,
    nestEggNeeded,
    nestEggNeededToday: nestEggNeeded / inflationFactor,
    gap,
    fundedRatio: nestEggNeeded > 0 ? projectedBalance / nestEggNeeded : null,
    onTrack,
    sustainableIncomeToday:
      (projectedBalance / inflationFactor) * (i.withdrawalRatePercent / 100) +
      i.otherAnnualIncome,
    requiredMonthly,
    extraMonthlyNeeded:
      requiredMonthly == null
        ? 0
        : Math.max(0, requiredMonthly - i.monthlyContribution),
  };
}

/**
 * Horizons for the milestone row: year 1, then every 5 years, only those that
 * land before retirement. The retirement date itself is appended by the caller.
 */
export function milestoneYears(yearsToRetire: number): number[] {
  const out: number[] = [];
  for (const y of [1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50]) {
    if (y < yearsToRetire) out.push(y);
  }
  return out;
}
