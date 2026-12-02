import type { MortgageFormState } from "../_components/mortgage-form";

/** Shared by the Mortgage page's form and the home page's read-only
 * Mortgage snapshot, so the two illustrative figures can't silently drift
 * apart — mortgage inputs aren't persisted anywhere yet, so both pages
 * start from this same hand-set baseline (see HANDOFF.md). */
export const DEFAULT_MORTGAGE_VALUES: MortgageFormState = {
  homePrice: 310000,
  homeValue: 310000,
  downPayment: 50000,
  currentBalance: 250000,
  originalLoanAmount: 260000,
  annualRatePercent: 6.5,
  remainingYears: 28,
  extraMonthlyPayment: 0,
  monthlyPmi: 150,
  pmiRemovalEnabled: true,
  pmiRemovalLtvPercent: 78,
  targetPayoffYears: 23,
  annualPropertyTax: 3600,
  annualHomeInsurance: 1800,
};
