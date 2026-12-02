import { pgTable } from "drizzle-orm/pg-core";
import { createInsertSchema, createUpdateSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const DEBT_TYPES = [
  "credit_card",
  "mortgage",
  "store_finance",
  "personal_loan",
  "other",
] as const;

/**
 * "manual" = balance lives entirely on this row. "ynab_account"/"mortgage"
 * link this debt's *balance only* to a live source (a cached YNAB account or
 * the `MortgageSettings` singleton) — every other field (APR, minimum
 * payment, original amount, opened date, due day, type, name) always lives
 * on this row and is freely editable regardless of source; linking only
 * ever seeds them once, at import time. See `resolveLiveBalance` in
 * `packages/api/src/services/debt.ts` for how the live figure is resolved.
 */
export const DEBT_SOURCES = ["manual", "ynab_account", "mortgage"] as const;

export const Debt = pgTable("debt", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  name: t.varchar({ length: 200 }).notNull(),
  debtType: t.varchar({ length: 20, enum: DEBT_TYPES }).notNull().default("other"),
  source: t.varchar({ length: 20, enum: DEBT_SOURCES }).notNull().default("manual"),
  // Only set when source = "ynab_account" — which cached YNAB account
  // (`YnabTransactionCache.accounts[].id`) to read a live balance from.
  // Nullable + unique: most rows are manual (null), but at most one debt
  // may link to a given YNAB account (Postgres treats each NULL as
  // distinct under a unique constraint, so many nulls is fine).
  ynabAccountId: t.varchar({ length: 100 }).unique(),
  // Authoritative when source = "manual"; also the fallback shown (with a
  // UI warning) if a linked source can't be resolved at read time (e.g. the
  // YNAB account was closed/removed from the cache).
  manualBalance: t.doublePrecision().notNull().default(0),
  annualRatePercent: t.doublePrecision().notNull().default(0),
  minimumPayment: t.doublePrecision().notNull().default(0),
  originalAmount: t.doublePrecision().notNull().default(0),
  openedDate: t.date(),
  dueDay: t.integer(),
  notes: t.text(),
  createdAt: t.timestamp().defaultNow().notNull(),
  updatedAt: t
    .timestamp({ mode: "date", withTimezone: true })
    .$onUpdateFn(() => new Date()),
}));

const debtTypeSchema = z.enum(DEBT_TYPES);
const debtSourceSchema = z.enum(DEBT_SOURCES);

export const CreateDebtSchema = createInsertSchema(Debt, {
  name: z.string().min(1).max(200),
  debtType: debtTypeSchema,
  source: debtSourceSchema,
  ynabAccountId: z.string().max(100).nullish(),
  manualBalance: z.number(),
  annualRatePercent: z.number().min(0),
  minimumPayment: z.number().min(0),
  originalAmount: z.number().min(0),
  openedDate: z.string().nullish(),
  dueDay: z.number().int().min(1).max(31).nullish(),
  notes: z.string().nullish(),
}).omit({ id: true, createdAt: true, updatedAt: true });

// Every field optional here (unlike CreateDebtSchema) — the web app sends
// genuinely partial updates: the edit form resends every field it shows
// except `source`/`ynabAccountId` (not editable there), while "convert to
// manual" sends only `source`/`ynabAccountId`/`manualBalance`.
export const UpdateDebtSchema = createUpdateSchema(Debt, {
  name: z.string().min(1).max(200).optional(),
  debtType: debtTypeSchema.optional(),
  source: debtSourceSchema.optional(),
  ynabAccountId: z.string().max(100).nullish(),
  manualBalance: z.number().optional(),
  annualRatePercent: z.number().min(0).optional(),
  minimumPayment: z.number().min(0).optional(),
  originalAmount: z.number().min(0).optional(),
  openedDate: z.string().nullish(),
  dueDay: z.number().int().min(1).max(31).nullish(),
  notes: z.string().nullish(),
}).omit({ id: true, createdAt: true, updatedAt: true });
