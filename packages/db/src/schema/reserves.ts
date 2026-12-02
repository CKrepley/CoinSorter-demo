import { pgTable } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

/**
 * The `/reserves` page's "Emergency" row splits the real YNAB "Emergency"
 * category's balance (Reserves group) across Bills/Funds/Subscriptions/
 * Spending by an adjustable two-level priority: group first, then category
 * within a group. This is CoinSorter-local planning math only — nothing here
 * is ever written back to YNAB, same as `CategoryGoalOverride`.
 *
 * `weightPercent` is nullable: null means "not yet customized," and the app
 * computes an equal split among every sibling that's also still null (see
 * `effectiveWeights` in `priority-pie.tsx`). The first time a user drags or
 * types a weight for any sibling, the UI writes the *whole* sibling set back
 * at once (`groupWeights.setAll` / `categoryConfig.setWeights`) so every row
 * ends up with an explicit, sum-to-100 value — there's no partial-pin state
 * to reconcile after that.
 */
export const ReserveGroupWeight = pgTable("reserve_group_weight", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  categoryGroupId: t.text().notNull().unique(),
  groupNameSnapshot: t.text().notNull(),
  weightPercent: t.doublePrecision(),
  /** Excludes this group entirely from the priority split — its share
   * redistributes to whichever groups are still visible, same as removing
   * a slice from `effectiveWeights`'s input array. See the identical
   * column on `ReserveCategoryConfig`. */
  hidden: t.boolean().notNull().default(false),
  /** Edit-Mode drag-to-reorder position for the "Group Priority" chart —
   * null means "not yet customized," falling back to `EMERGENCY_GROUP_NAMES`'
   * own fixed order (same nullable-until-touched convention as
   * `weightPercent`). Same idea as `FundGroup.priorityRank` in
   * fund-exchange.ts, just a nullable int here since there's a real fallback
   * order to defer to instead of every row always having one. */
  priorityRank: t.integer(),
  updatedAt: t
    .timestamp({ mode: "date", withTimezone: true })
    .$onUpdateFn(() => new Date()),
}));

export const SetReserveGroupWeightSchema = createInsertSchema(ReserveGroupWeight, {
  categoryGroupId: z.string().min(1),
  groupNameSnapshot: z.string().min(1),
  weightPercent: z.number(),
}).omit({ id: true, updatedAt: true });

export const SetReserveGroupHiddenSchema = z.object({
  categoryGroupId: z.string().min(1),
  groupNameSnapshot: z.string().min(1),
  hidden: z.boolean(),
});

export const SetReserveGroupOrderSchema = z.object({
  categoryGroupId: z.string().min(1),
  groupNameSnapshot: z.string().min(1),
  priorityRank: z.number().int(),
});

/**
 * Per-category config for the Emergency row's 4 group cards: the monthly
 * dollar baseline (seeded from the category's own YNAB goal, editable, same
 * "$ input" idiom as `CategorySplitGrid` — its ×6 is the 6-month reserve
 * target) and this category's priority weight within its own group's pie.
 * Two independent partial upserts write to this same row (see the router),
 * which is why both dollar and weight columns are nullable — inserting one
 * never needs to invent a value for the other.
 */
export const ReserveCategoryConfig = pgTable("reserve_category_config", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  categoryId: t.text().notNull().unique(),
  categoryGroupId: t.text().notNull(),
  categoryNameSnapshot: t.text().notNull(),
  monthlyAmountMilliunits: t.bigint({ mode: "number" }),
  weightPercent: t.doublePrecision(),
  /** Excludes this category from its group's priority split — see the
   * identical column on `ReserveGroupWeight` above. */
  hidden: t.boolean().notNull().default(false),
  /** Edit-Mode drag-to-reorder position within this category's own group's
   * table — null means "not yet customized," falling back to the category's
   * original YNAB order. See the identical column on `ReserveGroupWeight`. */
  priorityRank: t.integer(),
  updatedAt: t
    .timestamp({ mode: "date", withTimezone: true })
    .$onUpdateFn(() => new Date()),
}));

export const SetReserveCategoryMonthlyAmountSchema = z.object({
  categoryId: z.string().min(1),
  categoryGroupId: z.string().min(1),
  categoryNameSnapshot: z.string().min(1),
  monthlyAmountMilliunits: z.number().int(),
});

export const SetReserveCategoryWeightSchema = z.object({
  categoryId: z.string().min(1),
  categoryGroupId: z.string().min(1),
  categoryNameSnapshot: z.string().min(1),
  weightPercent: z.number(),
});

export const SetReserveCategoryHiddenSchema = z.object({
  categoryId: z.string().min(1),
  categoryGroupId: z.string().min(1),
  categoryNameSnapshot: z.string().min(1),
  hidden: z.boolean(),
});

export const SetReserveCategoryOrderSchema = z.object({
  categoryId: z.string().min(1),
  categoryGroupId: z.string().min(1),
  categoryNameSnapshot: z.string().min(1),
  priorityRank: z.number().int(),
});
