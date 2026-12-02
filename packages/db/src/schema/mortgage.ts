import { pgTable } from "drizzle-orm/pg-core";
import { z } from "zod/v4";

/**
 * Singleton row persisting the Mortgage page's form field values —
 * CoinSorter is single-user, so there's exactly one settings row, created
 * lazily on first access (mirrors `ensureCheckSettings`/
 * `ensureReservoirCheckSettings`). Every field mirrors `MortgageFormState`
 * (`apps/web/.../mortgage/_components/mortgage-form.tsx`) 1:1; defaults match
 * the pre-existing `DEFAULT_MORTGAGE_VALUES` illustrative baseline so a
 * freshly-created row looks identical to what both the Mortgage page and the
 * home page's Mortgage snapshot showed before persistence existed.
 */
export const MortgageSettings = pgTable("mortgage_settings", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  homePrice: t.doublePrecision().notNull().default(310000),
  homeValue: t.doublePrecision().notNull().default(310000),
  downPayment: t.doublePrecision().notNull().default(50000),
  currentBalance: t.doublePrecision().notNull().default(250000),
  // Independently editable — not derived from homePrice - downPayment, so a
  // user whose actual loan amount doesn't match that math (financed closing
  // costs, imprecise price/down-payment entries, etc.) can just type the
  // real figure in directly. Every consumer (amortization, current LTV, the
  // home page's Mortgage card) reads this field, not the price/down-payment
  // difference.
  originalLoanAmount: t.doublePrecision().notNull().default(260000),
  annualRatePercent: t.doublePrecision().notNull().default(6.5),
  remainingYears: t.doublePrecision().notNull().default(28),
  extraMonthlyPayment: t.doublePrecision().notNull().default(0),
  monthlyPmi: t.doublePrecision().notNull().default(150),
  pmiRemovalEnabled: t.boolean().notNull().default(true),
  pmiRemovalLtvPercent: t.doublePrecision().notNull().default(78),
  targetPayoffYears: t.doublePrecision().notNull().default(23),
  annualPropertyTax: t.doublePrecision().notNull().default(3600),
  annualHomeInsurance: t.doublePrecision().notNull().default(1800),
  updatedAt: t
    .timestamp({ mode: "date", withTimezone: true })
    .$onUpdateFn(() => new Date()),
}));

export const UpdateMortgageSettingsSchema = z.object({
  homePrice: z.number(),
  homeValue: z.number(),
  downPayment: z.number(),
  currentBalance: z.number(),
  originalLoanAmount: z.number(),
  annualRatePercent: z.number(),
  remainingYears: z.number(),
  extraMonthlyPayment: z.number(),
  monthlyPmi: z.number(),
  pmiRemovalEnabled: z.boolean(),
  pmiRemovalLtvPercent: z.number(),
  targetPayoffYears: z.number(),
  annualPropertyTax: z.number(),
  annualHomeInsurance: z.number(),
});
