import { pgTable } from "drizzle-orm/pg-core";
import { createInsertSchema, createUpdateSchema } from "drizzle-zod";
import { z } from "zod/v4";

/**
 * A shared fund's dedicated slice for one group or category: either a fixed
 * milliunit amount or a percentage of the fund's own `amountMilliunits`.
 * Ported from WishingWell_v2's fund-tracking dashboard ("The Fund Counter").
 */
export type FundLimit = { type: "fixed" | "percent"; value: number };

const fundLimitSchema = z.object({
  type: z.enum(["fixed", "percent"]),
  value: z.number().nonnegative(),
});

const dedicatedFundSplitsSchema = z.record(
  z.string(),
  z.number().int().nonnegative(),
);

export const FundGroup = pgTable("fund_group", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  name: t.varchar({ length: 256 }).notNull(),
  colorIndex: t.integer(),
  priorityRank: t.integer().notNull().default(0),
  createdAt: t.timestamp().defaultNow().notNull(),
  updatedAt: t
    .timestamp({ mode: "date", withTimezone: true })
    .$onUpdateFn(() => new Date()),
  // No `fund` column: a group's dedicated total is a pure rollup of its
  // categories' items' own dedicatedFundsMilliunits (see fund-exchange-math.ts),
  // matching WishingWell's own web app, which already treats a group's/
  // category's own fund column as vestigial.
}));

export const FundCategory = pgTable("fund_category", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  // Null = "ungrouped" bucket.
  groupId: t.uuid().references(() => FundGroup.id, { onDelete: "set null" }),
  name: t.varchar({ length: 256 }).notNull(),
  colorIndex: t.integer(),
  // "Pick one": the category's items are alternatives to each other, so at
  // most one of them is ever considered purchasable (purchasing power,
  // filtering) and the category contributes only its most expensive item to
  // item-value totals. Items' dedicated funds are pooled across the category
  // instead of belonging to each item — see `services/fund-exchange-math.ts`.
  oneItem: t.boolean().notNull().default(false),
  // "Bundle" (all or nothing): the category's items are bought together as a
  // single unit — purchasing power includes all of them or none.
  bundle: t.boolean().notNull().default(false),
  priorityRank: t.integer().notNull().default(0),
  createdAt: t.timestamp().defaultNow().notNull(),
  updatedAt: t
    .timestamp({ mode: "date", withTimezone: true })
    .$onUpdateFn(() => new Date()),
}));

export const FundItem = pgTable("fund_item", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  categoryId: t
    .uuid()
    .notNull()
    .references(() => FundCategory.id, { onDelete: "cascade" }),
  name: t.varchar({ length: 256 }).notNull(),
  notes: t.text(),
  priceMilliunits: t.bigint({ mode: "number" }),
  imageUrl: t.text(),
  productUrl: t.text(),
  // Derived server-side as the sum of dedicatedFundSplits — never accepted
  // directly from a client. See services/fund-exchange.ts's splitsTotal.
  dedicatedFundsMilliunits: t.bigint({ mode: "number" }),
  // sharedFundId -> milliunits. Purely a bookkeeping breakdown of how an
  // item's own dedicatedFundsMilliunits is attributed across shared funds —
  // doesn't change any purchasing-power math on its own.
  dedicatedFundSplits: t.jsonb().$type<Record<string, number>>(),
  // GLOBAL across the whole board, not per-category — every item, in every
  // category/group, shares this one ranking space (see
  // `services/fund-exchange.ts`'s `reorderItems`/`moveItem`/`moveItemGlobal`
  // for how it's kept that way on every write). A category's own item list
  // (`ItemsPanel`) sorts/filters this same field down to just its own items,
  // which is what makes "priority within category" fall out for free — e.g.
  // an item ranked 4th overall with no other in-category item ranked lower
  // reads as that category's #1, while still 4th on the Exchange page's
  // "Priority Mode" combined table (`PriorityModeTable`). Reordering within
  // one category only ever permutes the rank VALUES already held by that
  // category's own items (never resets them to a dense 0..N-1), so it can
  // never collide with or disturb any other category's ranks.
  priorityRank: t.integer().notNull().default(0),
  selectedForPurchase: t.boolean().notNull().default(false),
  createdAt: t.timestamp().defaultNow().notNull(),
  updatedAt: t
    .timestamp({ mode: "date", withTimezone: true })
    .$onUpdateFn(() => new Date()),
}));

/**
 * A configurable shared budget, independent of every other shared fund. Its
 * membership is NOT client-editable — `name` and `amountMilliunits` mirror
 * one YNAB category 1:1 (`ynabCategoryId`), kept in sync from the cached
 * YNAB snapshot by `syncSharedFundsFromYnab` (see services/fund-exchange.ts)
 * every time a shared fund's own row is read. Only the exact "Savings"
 * category group is eligible — not any group whose name merely starts with
 * "Savings".
 *
 * It either contributes to every category (`applyToAll`) or only to the
 * categories in `groupIds`' groups plus the categories listed directly in
 * `categoryIds`.
 *
 * Within a limited (non-applyToAll) fund, `groupLimits`/`categoryLimits`
 * carve a dedicated slice of `amountMilliunits` for specific groups/
 * categories (fixed milliunits or % of the fund). Whatever's left after
 * every carved slice is the fund's non-dedicated remainder, which flows in
 * full to every other in-scope group/category — not divided further across
 * multiple claimants. A category whose group already has a limit entry gets
 * no entry of its own; the group's slice covers it.
 */
export const SharedFund = pgTable("shared_fund", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  name: t.varchar({ length: 256 }).notNull(),
  amountMilliunits: t.bigint({ mode: "number" }),
  /** The YNAB category (inside the "Savings" group) this fund mirrors. */
  ynabCategoryId: t.text().unique(),
  applyToAll: t.boolean().notNull().default(true),
  categoryIds: t.uuid().array(),
  groupIds: t.uuid().array(),
  groupLimits: t.jsonb().$type<Record<string, FundLimit>>(),
  categoryLimits: t.jsonb().$type<Record<string, FundLimit>>(),
  priorityRank: t.integer().notNull().default(0),
  createdAt: t.timestamp().defaultNow().notNull(),
  updatedAt: t
    .timestamp({ mode: "date", withTimezone: true })
    .$onUpdateFn(() => new Date()),
}));

export const CreateFundGroupSchema = createInsertSchema(FundGroup, {
  name: z.string().min(1).max(256),
}).omit({ id: true, createdAt: true, updatedAt: true, priorityRank: true });

export const UpdateFundGroupSchema = createUpdateSchema(FundGroup, {
  name: z.string().min(1).max(256),
}).omit({ createdAt: true, updatedAt: true });

export const CreateFundCategorySchema = createInsertSchema(FundCategory, {
  name: z.string().min(1).max(256),
}).omit({ id: true, createdAt: true, updatedAt: true, priorityRank: true });

export const UpdateFundCategorySchema = createUpdateSchema(FundCategory, {
  name: z.string().min(1).max(256),
}).omit({ createdAt: true, updatedAt: true });

export const CreateFundItemSchema = createInsertSchema(FundItem, {
  name: z.string().min(1).max(256),
  dedicatedFundSplits: dedicatedFundSplitsSchema.optional(),
}).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  priorityRank: true,
  selectedForPurchase: true,
  dedicatedFundsMilliunits: true,
});

export const UpdateFundItemSchema = createUpdateSchema(FundItem, {
  name: z.string().min(1).max(256),
  dedicatedFundSplits: dedicatedFundSplitsSchema.optional(),
}).omit({
  createdAt: true,
  updatedAt: true,
  priorityRank: true,
  selectedForPurchase: true,
  dedicatedFundsMilliunits: true,
});

/**
 * Only scope/limits are ever client-editable — `name`, `amountMilliunits`,
 * and `ynabCategoryId` are owned by `syncSharedFundsFromYnab` and never
 * accepted from the client.
 */
export const UpdateSharedFundSchema = createUpdateSchema(SharedFund, {
  categoryIds: z.array(z.uuid()).optional(),
  groupIds: z.array(z.uuid()).optional(),
  groupLimits: z.record(z.string(), fundLimitSchema).optional(),
  categoryLimits: z.record(z.string(), fundLimitSchema).optional(),
}).omit({ createdAt: true, updatedAt: true, name: true, amountMilliunits: true, ynabCategoryId: true });

