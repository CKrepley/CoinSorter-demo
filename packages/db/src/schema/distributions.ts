import { pgTable } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

import { PaycheckRuleMatch } from "./paycheck-rules";

/**
 * One attempt to distribute a matched paycheck across YNAB categories.
 * `distributionSplits` (below) holds the actual per-category breakdown.
 */
export const DistributionHistory = pgTable("distribution_history", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  // No onDelete cascade/set-null here on purpose: this row is the record of
  // real money having moved in YNAB. A match that's been distributed must
  // not be deletable without dealing with this first — see matches.delete
  // in the paycheck router, which turns the resulting FK violation into a
  // friendly error. Contrast with PaycheckRule -> PaycheckRuleMatch, which
  // is intentionally NOT protected this way: rules are just reusable
  // routine definitions, not history, so deleting one should never be
  // blocked by matches it happened to produce.
  paycheckRuleMatchId: t
    .uuid()
    .notNull()
    .references(() => PaycheckRuleMatch.id),
  ynabBudgetId: t.text().notNull(),
  // The YNAB budget month (first-of-month date) the splits were applied to.
  ynabMonth: t.date().notNull(),
  totalAmountMilliunits: t.bigint({ mode: "number" }).notNull(),
  // "previewed" = the "Local Testing" firewall was on at apply time — computed
  // and logged only, no write was made against YNAB. "applying"/"applied"/
  // "failed" = a real write was attempted (firewall off) — "applying" is
  // persisted before the per-split loop starts so a crash mid-flight is
  // visible rather than silently lost; "applied" means every split's real
  // `applyCategoryBudgetDelta` call succeeded; "failed" means the loop
  // stopped partway (see `DistributionSplit.applied`/`appliedError` for which
  // splits actually went through). "reversed" = a previewed OR applied
  // distribution was fully undone (locally only for "previewed"; a real
  // opposite YNAB write for "applied"/"failed") — see `reverseDistribution`
  // in distribution.ts. "reverse_failed" = reversing an "applied"/"failed"
  // entry's real YNAB undo itself failed partway — never silently reported
  // as "reversed" when the real budget might still be out of sync.
  status: t
    .varchar({
      length: 32,
      enum: [
        "draft",
        "previewed",
        "applying",
        "applied",
        "failed",
        "reversed",
        "reverse_failed",
      ],
    })
    .notNull()
    .default("draft"),
  appliedAt: t.timestamp(),
  reversedAt: t.timestamp(),
  // Set when status is "failed" or "reverse_failed" — the real YNAB error
  // that stopped the apply/reverse loop, surfaced to the Distribution Log.
  failureReason: t.text(),
  createdAt: t.timestamp().defaultNow().notNull(),
}));

/**
 * A single category's slice of a distribution. Kept as rows (not a jsonb
 * array on DistributionHistory) so per-category history is queryable.
 */
export const DistributionSplit = pgTable("distribution_split", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  distributionHistoryId: t
    .uuid()
    .notNull()
    .references(() => DistributionHistory.id, { onDelete: "cascade" }),
  ynabCategoryId: t.text().notNull(),
  ynabCategoryGroupId: t.text(),
  // Denormalized so history reads without a live YNAB call.
  categoryNameSnapshot: t.text().notNull(),
  amountMilliunits: t.bigint({ mode: "number" }).notNull(),
  // The category's cached balance immediately before/after this split, for
  // the Distribution Log's before/amount/after display — nullable since rows
  // logged before this field existed have neither. Added via a hand-written
  // `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` (see HANDOFF.md), not
  // `drizzle-kit push`.
  balanceBeforeMilliunits: t.bigint({ mode: "number" }),
  balanceAfterMilliunits: t.bigint({ mode: "number" }),
  // Whether THIS split's own real `applyCategoryBudgetDelta` call succeeded
  // (only meaningful when the parent `DistributionHistory.status` is
  // "applying"/"applied"/"failed"/"reversed"/"reverse_failed" — stays false
  // for a purely "previewed" row, since nothing was ever attempted). Reverse
  // only ever undoes splits where this is true.
  applied: t.boolean().notNull().default(false),
  appliedError: t.text(),
  createdAt: t.timestamp().defaultNow().notNull(),
}));

/**
 * Placeholder only. Exact allocation semantics (fixed amount vs. percentage
 * vs. fill-to-goal-target vs. priority waterfall) are an open product
 * question — see PLAN.md. The MVP distribution view works via manual
 * per-category entry regardless, so this table isn't read/written yet.
 */
export const DistributionRuleConfig = pgTable("distribution_rule_config", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  name: t.varchar({ length: 256 }).notNull(),
  isActive: t.boolean().notNull().default(true),
  config: t.jsonb().notNull(),
  createdAt: t.timestamp().defaultNow().notNull(),
  updatedAt: t
    .timestamp({ mode: "date", withTimezone: true })
    .$onUpdateFn(() => new Date()),
}));

export const CreateDistributionHistorySchema = createInsertSchema(
  DistributionHistory,
).omit({
  id: true,
  status: true,
  appliedAt: true,
  createdAt: true,
});

/**
 * A one-off distribution triggered directly from a transaction (currently:
 * the "Distribute" button on the Transactions page for a stray "Inflow:
 * Ready to Assign" transaction) — deliberately NOT a `PaycheckRuleMatch`. A
 * rule represents a specific, recurring detection pattern (payee name +
 * date-of-month cadence); this is just "the user clicked Distribute on this
 * one transaction," so it gets its own minimal, unrelated record instead of
 * borrowing the rule-match/history machinery, which would misleadingly imply
 * a rule was ever involved. Combines what the rule flow splits across two
 * tables (`PaycheckRuleMatch` + `DistributionHistory`) into one, since this
 * is inherently one-shot — no re-matching, no reuse. Marking a transaction
 * "already handled" going forward is the user's own responsibility (e.g. a
 * memo timestamp written directly in YNAB), not tracked here.
 */
export const DirectDistribution = pgTable("direct_distribution", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  ynabTransactionId: t.text().notNull().unique(),
  ynabBudgetId: t.text().notNull(),
  payeeNameSnapshot: t.text(),
  transactionDate: t.date().notNull(),
  totalAmountMilliunits: t.bigint({ mode: "number" }).notNull(),
  // Only known once a preview has actually been logged (see
  // `direct_distribution_split`) — resolved live from YNAB at that point.
  ynabMonth: t.date(),
  // Mirrors `DistributionHistory.status` — see its doc comment for what each
  // value means. "reversed" = a previewed OR applied distribution was fully
  // undone — see `reverseDirectDistribution` in direct-distribution.ts.
  // Terminal, same as before: per the doc comment above, a direct
  // distribution is inherently one-shot, so reversing it doesn't reopen the
  // source transaction for redistribution — it just corrects the log/history
  // record (and, once real writes are in play, the real YNAB budget too).
  status: t
    .varchar({
      length: 32,
      enum: [
        "pending",
        "previewed",
        "applying",
        "applied",
        "failed",
        "reversed",
        "reverse_failed",
      ],
    })
    .notNull()
    .default("pending"),
  appliedAt: t.timestamp(),
  reversedAt: t.timestamp(),
  failureReason: t.text(),
  createdAt: t.timestamp().defaultNow().notNull(),
}));

/** Mirrors `DistributionSplit` — one category's slice of a `DirectDistribution`. */
export const DirectDistributionSplit = pgTable("direct_distribution_split", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  directDistributionId: t
    .uuid()
    .notNull()
    .references(() => DirectDistribution.id, { onDelete: "cascade" }),
  ynabCategoryId: t.text().notNull(),
  ynabCategoryGroupId: t.text(),
  categoryNameSnapshot: t.text().notNull(),
  amountMilliunits: t.bigint({ mode: "number" }).notNull(),
  // See the matching fields on `DistributionSplit` above.
  balanceBeforeMilliunits: t.bigint({ mode: "number" }),
  balanceAfterMilliunits: t.bigint({ mode: "number" }),
  applied: t.boolean().notNull().default(false),
  appliedError: t.text(),
  createdAt: t.timestamp().defaultNow().notNull(),
}));

export const CreateDirectDistributionSchema = z.object({
  ynabTransactionId: z.string().min(1),
  transactionDate: z.string().min(1),
  totalAmountMilliunits: z.number().int(),
  payeeNameSnapshot: z.string().nullable(),
});
