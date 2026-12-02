import { pgTable } from "drizzle-orm/pg-core";
import { createInsertSchema, createUpdateSchema } from "drizzle-zod";
import { z } from "zod/v4";

/**
 * A recurring definition of "when to expect a paycheck" — payee + a recurring
 * date pattern. This table is the only place a paycheck is "defined." YNAB's
 * transaction data is never written to; matching only ever reads from YNAB.
 */
export const PaycheckRule = pgTable("paycheck_rule", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  name: t.varchar({ length: 256 }).notNull(),
  payeeName: t.varchar({ length: 256 }).notNull(),
  // Same `*`-wildcard syntax as payeeName (see wildcardToRegExp in
  // paycheck-check.ts). Empty string (the default) preserves the original
  // hardcoded behavior: require a blank memo. A bare "*" means "not blank"
  // rather than a literal any-including-blank match — a wildcard has nothing
  // to say about a memo that isn't there, so it only makes sense to check it
  // against a memo that exists.
  memoPattern: t.varchar({ length: 256 }).notNull().default(""),
  // e.g. { type: "monthly_days", days: [1, 16], toleranceDays: 3 }
  datePattern: t.jsonb().$type<DatePattern>().notNull(),
  // How far back a check for this rule looks for a candidate transaction,
  // e.g. amount=30, unit="days" == "last 30 days". Per-rule (not global) so
  // different paycheck cadences can each look back an appropriate window.
  lookbackAmount: t.integer().notNull().default(45),
  lookbackUnit: t
    .varchar({ length: 16, enum: ["days", "weeks", "months"] })
    .notNull()
    .default("days"),
  isActive: t.boolean().notNull().default(true),
  // Pre-fills a match's split form so a recurring paycheck doesn't need its
  // category amounts re-entered from scratch every time — the split form
  // still opens editable, this is just a starting point, not an auto-apply.
  templateSplits: t.jsonb().$type<PaycheckTemplateSplit[]>().notNull().default([]),
  // Which whole category-group cards / individual category fields the split
  // grid starts with collapsed out of view — same pre-fill-only relationship
  // to the live form as templateSplits above (editable there, never synced
  // back automatically; only "Save Template" persists changes).
  hiddenCategoryGroupIds: t.jsonb().$type<string[]>().notNull().default([]),
  hiddenCategoryIds: t.jsonb().$type<string[]>().notNull().default([]),
  createdAt: t.timestamp().defaultNow().notNull(),
  updatedAt: t
    .timestamp({ mode: "date", withTimezone: true })
    .$onUpdateFn(() => new Date()),
}));

export interface PaycheckTemplateSplit {
  categoryId: string;
  categoryGroupId: string;
  categoryNameSnapshot: string;
  amountMilliunits: number;
}

/** Converts a rule's lookback window to a day count. Months are treated as a
 * flat 30 days (this only bounds a transaction search window, not calendar
 * accounting, so exact month lengths don't matter). */
export function lookbackToDays(amount: number, unit: "days" | "weeks" | "months"): number {
  const multiplier = unit === "days" ? 1 : unit === "weeks" ? 7 : 30;
  return amount * multiplier;
}

export interface DatePattern {
  type: "monthly_days";
  /** Day-of-month values (1-31) the paycheck is expected on. */
  days: number[];
  /** How many days on either side of an expected day still counts as a match. */
  toleranceDays: number;
}

const datePatternSchema = z.object({
  type: z.literal("monthly_days"),
  days: z.array(z.number().int().min(1).max(31)).min(1),
  toleranceDays: z.number().int().min(0).max(15),
});

const lookbackUnitSchema = z.enum(["days", "weeks", "months"]);

export const CreatePaycheckRuleSchema = createInsertSchema(PaycheckRule, {
  name: z.string().min(1).max(256),
  payeeName: z.string().min(1).max(256),
  memoPattern: z.string().max(256).default(""),
  datePattern: datePatternSchema,
  lookbackAmount: z.number().int().min(1).max(3650),
  lookbackUnit: lookbackUnitSchema,
}).omit({
  id: true,
  templateSplits: true,
  hiddenCategoryGroupIds: true,
  hiddenCategoryIds: true,
  createdAt: true,
  updatedAt: true,
});

export const UpdatePaycheckRuleSchema = createUpdateSchema(PaycheckRule, {
  name: z.string().min(1).max(256),
  payeeName: z.string().min(1).max(256),
  memoPattern: z.string().max(256).default(""),
  datePattern: datePatternSchema,
  lookbackAmount: z.number().int().min(1).max(3650),
  lookbackUnit: lookbackUnitSchema,
}).omit({
  templateSplits: true,
  hiddenCategoryGroupIds: true,
  hiddenCategoryIds: true,
  createdAt: true,
  updatedAt: true,
});

const templateSplitSchema = z.object({
  categoryId: z.string().min(1),
  categoryGroupId: z.string().min(1),
  categoryNameSnapshot: z.string().min(1),
  amountMilliunits: z.number().int(),
});

export const SetPaycheckRuleTemplateSchema = z.object({
  id: z.uuid(),
  splits: z.array(templateSplitSchema),
  hiddenCategoryGroupIds: z.array(z.string().min(1)).default([]),
  hiddenCategoryIds: z.array(z.string().min(1)).default([]),
});

/**
 * One real YNAB transaction that satisfied a rule. `ynabTransactionId` is
 * unique — this is the idempotency guard that stops the same transaction
 * from ever being recorded (or distributed) twice.
 *
 * A rule is a reusable "routine" (payee + date pattern), not history — it
 * can be freely edited or deleted without touching the matches it already
 * produced. `paycheckRuleId` is therefore nullable with ON DELETE SET NULL,
 * and the rule's name/payee are snapshotted at match time so a match stays
 * self-describing even after its rule is gone or edited.
 */
export const PaycheckRuleMatch = pgTable("paycheck_rule_match", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  paycheckRuleId: t.uuid().references(() => PaycheckRule.id, { onDelete: "set null" }),
  ruleNameSnapshot: t.text().notNull(),
  payeeNameSnapshot: t.text().notNull(),
  ynabTransactionId: t.text().notNull().unique(),
  ynabBudgetId: t.text().notNull(),
  transactionDate: t.date().notNull(),
  amountMilliunits: t.bigint({ mode: "number" }).notNull(),
  // "previewed" = the "Local Testing" firewall was on when this match was
  // distributed — computed and logged only, no write was made against YNAB.
  // "distributed" = a real distribution succeeded (firewall off) — set by
  // `applyDistribution` in distribution.ts. "error" = a real distribution's
  // per-category writes stopped partway; see `DistributionHistory.status`/
  // `failureReason` on the resulting history row for detail. "distributing"
  // isn't currently set (the whole apply happens within one request), kept
  // for a future async/queued apply path.
  status: t
    .varchar({
      length: 32,
      enum: ["matched", "previewed", "distributing", "distributed", "error"],
    })
    .notNull()
    .default("matched"),
  matchedAt: t.timestamp().defaultNow().notNull(),
  // Set once a distribution completes for this match — the memo we WOULD
  // write to the real YNAB transaction if/when writes are ever turned on
  // (see the standing read-only constraint in PLAN.md). Purely our own
  // record for now; never sent to YNAB.
  processedMemo: t.text(),
}));
