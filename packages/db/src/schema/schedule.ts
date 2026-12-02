import { pgTable } from "drizzle-orm/pg-core";
import { z } from "zod/v4";

/**
 * Per-category "hidden from /schedule" override — CoinSorter-local, purely
 * a display filter; never touches YNAB's own category `hidden` flag (a
 * truly-hidden-in-YNAB category is already excluded upstream, before it
 * ever reaches this table's consumers). Categories only, not groups —
 * `/schedule` is already one table per real YNAB group, so "hiding" a
 * whole group just means not visiting that group's table/tab; this is for
 * decluttering a handful of noisy categories within a group you still want
 * to see. A row's mere existence means "hidden" (insert to hide, delete to
 * unhide) — there's no other per-category state to preserve here, unlike
 * `ReserveCategoryConfig`'s `hidden` column, which has to survive alongside
 * that row's own weight/monthly-amount fields.
 */
export const ScheduleHiddenCategory = pgTable("schedule_hidden_category", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  categoryId: t.text().notNull().unique(),
  categoryGroupId: t.text().notNull(),
  categoryNameSnapshot: t.text().notNull(),
  createdAt: t.timestamp().defaultNow().notNull(),
}));

export const SetScheduleCategoryHiddenSchema = z.object({
  categoryId: z.string().min(1),
  categoryGroupId: z.string().min(1),
  categoryNameSnapshot: z.string().min(1),
});
