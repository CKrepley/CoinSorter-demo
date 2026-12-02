import { pgTable } from "drizzle-orm/pg-core";
import { z } from "zod/v4";

/**
 * Singleton row persisting the Reserves page's Retirement calculator inputs —
 * single-user, so exactly one row, created lazily on first access (mirrors
 * `MortgageSettings`). All money fields are whole DOLLARS (like the mortgage
 * table), not milliunits; the calculator converts the YNAB balance itself.
 *
 * `monthlyContribution` is nullable on purpose: null means "use the
 * Retirement category's own Monthly goal amount from YNAB", so the default
 * tracks the real goal instead of a stale copy of it.
 */
export const RetirementSettings = pgTable("retirement_settings", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  currentAge: t.doublePrecision().notNull().default(35),
  retirementAge: t.doublePrecision().notNull().default(65),
  // Desired yearly spending in retirement, in TODAY's dollars.
  desiredAnnualIncome: t.doublePrecision().notNull().default(60000),
  // Other yearly income in retirement (Social Security, pension), today's dollars.
  otherAnnualIncome: t.doublePrecision().notNull().default(0),
  expectedReturnPercent: t.doublePrecision().notNull().default(6),
  inflationPercent: t.doublePrecision().notNull().default(2.5),
  // Safe-withdrawal rate used to turn needed income into a needed nest egg.
  withdrawalRatePercent: t.doublePrecision().notNull().default(4),
  monthlyContribution: t.doublePrecision(),
  updatedAt: t
    .timestamp({ mode: "date", withTimezone: true })
    .$onUpdateFn(() => new Date()),
}));

export const UpdateRetirementSettingsSchema = z.object({
  currentAge: z.number().min(0).max(120),
  retirementAge: z.number().min(0).max(120),
  desiredAnnualIncome: z.number().min(0),
  otherAnnualIncome: z.number().min(0),
  expectedReturnPercent: z.number().min(-20).max(30),
  inflationPercent: z.number().min(-10).max(30),
  withdrawalRatePercent: z.number().min(0).max(100),
  monthlyContribution: z.number().min(0).nullable(),
});
