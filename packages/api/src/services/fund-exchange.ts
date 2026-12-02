import { asc, eq, inArray } from "drizzle-orm";

import { db } from "@coinsorter/db/client";
import type { FundLimit } from "@coinsorter/db/schema";
import { FundCategory, FundGroup, FundItem, SharedFund } from "@coinsorter/db/schema";

import {
  categoryFundBreakdown,
  computeItemFundDraws,
  fundDedicatedTotal,
  fundItemDrainTotal,
  fundRemaining,
  groupSharedPoolTotal,
  itemsValue,
  sanitizeLimits,
  splitsTotal,
  summarizePurchasingPowerLedger,
} from "./fund-exchange-math";
import { getCachedCategories } from "./ynab-cache";

/**
 * Shared funds are sourced entirely from this exact YNAB category group
 * name — NOT any group whose name merely starts with "Savings" (e.g.
 * "Savings - Vacation" doesn't count, only a group literally named "Savings").
 */
const FUNDS_GROUP_NAME = "Savings";

// --- Plain list/CRUD helpers -----------------------------------------------

export function listGroups() {
  return db.query.FundGroup.findMany({ orderBy: asc(FundGroup.priorityRank) });
}

export function listCategories() {
  return db.query.FundCategory.findMany({ orderBy: asc(FundCategory.priorityRank) });
}

export function listItems() {
  return db.query.FundItem.findMany({ orderBy: asc(FundItem.priorityRank) });
}

export function listSharedFunds() {
  return db.query.SharedFund.findMany({ orderBy: asc(SharedFund.priorityRank) });
}

async function nextRank(rows: { priorityRank: number }[]): Promise<number> {
  return (rows.at(-1)?.priorityRank ?? -1) + 1;
}

export async function createGroup(input: { name: string; colorIndex?: number | null }) {
  const rank = await nextRank(await listGroups());
  const [row] = await db
    .insert(FundGroup)
    .values({ name: input.name, colorIndex: input.colorIndex ?? null, priorityRank: rank })
    .returning();
  return row;
}

export async function updateGroup(id: string, input: { name: string; colorIndex?: number | null }) {
  const [row] = await db
    .update(FundGroup)
    .set({ name: input.name, colorIndex: input.colorIndex ?? null })
    .where(eq(FundGroup.id, id))
    .returning();
  return row;
}

/** Bulk-persists a full new ordering. */
export async function reorderGroups(orderedIds: string[]) {
  for (let i = 0; i < orderedIds.length; i++) {
    await db.update(FundGroup).set({ priorityRank: i }).where(eq(FundGroup.id, orderedIds[i]!));
  }
}

/** Real delete — FundCategory.groupId is ON DELETE SET NULL, so its categories become ungrouped, not removed. */
export async function deleteGroup(id: string) {
  return db.delete(FundGroup).where(eq(FundGroup.id, id)).returning();
}

export async function createCategory(input: { name: string; groupId?: string | null; colorIndex?: number | null }) {
  const groupId = input.groupId ?? null;
  const siblings = (await listCategories()).filter((c) => c.groupId === groupId);
  const rank = await nextRank(siblings);
  const [row] = await db
    .insert(FundCategory)
    .values({ name: input.name, groupId, colorIndex: input.colorIndex ?? null, priorityRank: rank })
    .returning();
  return row;
}

export async function updateCategory(
  id: string,
  input: { name: string; groupId?: string | null; colorIndex?: number | null; oneItem?: boolean; bundle?: boolean },
) {
  const [row] = await db
    .update(FundCategory)
    .set({
      name: input.name,
      groupId: input.groupId ?? null,
      colorIndex: input.colorIndex ?? null,
      // Left alone when the caller doesn't send it.
      ...(input.oneItem !== undefined && { oneItem: input.oneItem }),
      ...(input.bundle !== undefined && { bundle: input.bundle }),
    })
    .where(eq(FundCategory.id, id))
    .returning();
  return row;
}

export async function reorderCategories(orderedIds: string[]) {
  for (let i = 0; i < orderedIds.length; i++) {
    await db.update(FundCategory).set({ priorityRank: i }).where(eq(FundCategory.id, orderedIds[i]!));
  }
}

/**
 * Strips a category out of every shared fund's scope: its id in `categoryIds`
 * and its carved-out slice in `categoryLimits`. Without this a removed
 * category leaves a phantom carved slice behind, which keeps a chunk of the
 * fund from reaching anything else (the fund's remainder is what's left after
 * every carved slice).
 */
async function removeCategoryFromSharedFunds(categoryId: string) {
  const funds = await db.query.SharedFund.findMany();
  for (const fund of funds) {
    const inScope = fund.categoryIds?.includes(categoryId) ?? false;
    const hasLimit = fund.categoryLimits != null && categoryId in fund.categoryLimits;
    if (!inScope && !hasLimit) continue;
    const remainingLimits = Object.fromEntries(
      Object.entries(fund.categoryLimits ?? {}).filter(([key]) => key !== categoryId),
    );
    await db
      .update(SharedFund)
      .set({
        categoryIds: fund.categoryIds ? fund.categoryIds.filter((cid) => cid !== categoryId) : fund.categoryIds,
        categoryLimits: Object.keys(remainingLimits).length > 0 ? remainingLimits : null,
      })
      .where(eq(SharedFund.id, fund.id));
  }
}

/**
 * Real delete — FundItem.categoryId is ON DELETE CASCADE, so its items go
 * with it (and their allocations, which live on the item rows). Also scrubs
 * the category out of every shared fund's scope/limits.
 */
export async function deleteCategory(id: string) {
  await removeCategoryFromSharedFunds(id);
  return db.delete(FundCategory).where(eq(FundCategory.id, id)).returning();
}

/**
 * "Purchased" on a category: it and all its items are removed from the board
 * and every allocation they held is cleared (the allocations live on the item
 * rows, so they go with them; shared-fund references are scrubbed). Same
 * mechanics as `deleteCategory` — kept as its own entry point so a future
 * purchase-history feature has one place to hook in.
 */
export async function purchaseCategory(id: string) {
  return deleteCategory(id);
}

async function getItemsForCategory(categoryId: string) {
  return db.query.FundItem.findMany({
    where: eq(FundItem.categoryId, categoryId),
    orderBy: asc(FundItem.priorityRank),
  });
}

export async function createItem(input: {
  categoryId: string;
  name: string;
  notes?: string | null;
  priceMilliunits?: number | null;
  imageUrl?: string | null;
  productUrl?: string | null;
  dedicatedFundSplits?: Record<string, number> | null;
}) {
  // Global next rank (not just this category's own) — priorityRank is one
  // shared ranking space across the whole board (see the schema-file
  // comment), so a new item has to land after every existing item's rank,
  // not just this category's, or it could collide with/undercut another
  // category's items when the two interleave in Priority Mode's combined
  // table.
  const rank = await nextRank(await listItems());
  const dedicatedFundSplits = input.dedicatedFundSplits ?? null;
  const [row] = await db
    .insert(FundItem)
    .values({
      categoryId: input.categoryId,
      name: input.name,
      notes: input.notes ?? null,
      priceMilliunits: input.priceMilliunits ?? null,
      imageUrl: input.imageUrl ?? null,
      productUrl: input.productUrl ?? null,
      dedicatedFundsMilliunits: splitsTotal(dedicatedFundSplits),
      dedicatedFundSplits,
      priorityRank: rank,
    })
    .returning();
  return row;
}

export async function updateItem(
  id: string,
  input: {
    name: string;
    /** Moves the item to another category. Items never change group directly — only via the category they live in. */
    categoryId?: string;
    notes?: string | null;
    priceMilliunits?: number | null;
    imageUrl?: string | null;
    productUrl?: string | null;
    dedicatedFundSplits?: Record<string, number> | null;
  },
) {
  const dedicatedFundSplits = input.dedicatedFundSplits ?? null;
  const [row] = await db
    .update(FundItem)
    .set({
      name: input.name,
      // Left alone when the caller doesn't send it.
      ...(input.categoryId !== undefined && { categoryId: input.categoryId }),
      notes: input.notes ?? null,
      priceMilliunits: input.priceMilliunits ?? null,
      imageUrl: input.imageUrl ?? null,
      productUrl: input.productUrl ?? null,
      dedicatedFundsMilliunits: splitsTotal(dedicatedFundSplits),
      dedicatedFundSplits,
    })
    .where(eq(FundItem.id, id))
    .returning();
  return row;
}

export function setItemSelectedForPurchase(id: string, selected: boolean) {
  return db.update(FundItem).set({ selectedForPurchase: selected }).where(eq(FundItem.id, id)).returning();
}

export async function setAllItemsSelectedForPurchase(categoryId: string, selected: boolean) {
  const items = await getItemsForCategory(categoryId);
  for (const item of items) {
    await db.update(FundItem).set({ selectedForPurchase: selected }).where(eq(FundItem.id, item.id));
  }
}

/** Checks/unchecks the purchase list to match a purchasing-power filter's picks. */
export async function applyPurchaseSelection(includedIds: string[], excludedIds: string[]) {
  for (const id of includedIds) {
    await db.update(FundItem).set({ selectedForPurchase: true }).where(eq(FundItem.id, id));
  }
  for (const id of excludedIds) {
    await db.update(FundItem).set({ selectedForPurchase: false }).where(eq(FundItem.id, id));
  }
}

/** Real delete. */
export function deleteItem(id: string) {
  return db.delete(FundItem).where(eq(FundItem.id, id)).returning();
}

/**
 * "Purchased" on an item: removed from the board, and its allocation
 * (`dedicatedFundSplits` / `dedicatedFundsMilliunits`) is cleared by virtue of
 * living on the row being deleted — every shared fund's "Allocated" figure and
 * every category/group rollup is derived from item rows, so they update on the
 * next read. Own entry point for the same future-hook reason as
 * `purchaseCategory`.
 */
export function purchaseItem(id: string) {
  return deleteItem(id);
}

/** Swaps this item's rank with its neighbor in the given direction, within its own category. */
export async function moveItem(id: string, categoryId: string, direction: -1 | 1) {
  const categoryItems = await getItemsForCategory(categoryId);
  const index = categoryItems.findIndex((item) => item.id === id);
  const swapIndex = index + direction;
  if (index === -1 || swapIndex < 0 || swapIndex >= categoryItems.length) return;

  const current = categoryItems[index]!;
  const neighbor = categoryItems[swapIndex]!;
  await db.update(FundItem).set({ priorityRank: neighbor.priorityRank }).where(eq(FundItem.id, current.id));
  await db.update(FundItem).set({ priorityRank: current.priorityRank }).where(eq(FundItem.id, neighbor.id));
}

/** Same swap as `moveItem`, against the WHOLE board's item order instead of
 * one category's — the Exchange page's Priority Mode table's own up/down
 * arrows (`PriorityModeTable`), which reorder across every category/group at
 * once. */
export async function moveItemGlobal(id: string, direction: -1 | 1) {
  const allItems = await listItems();
  const index = allItems.findIndex((item) => item.id === id);
  const swapIndex = index + direction;
  if (index === -1 || swapIndex < 0 || swapIndex >= allItems.length) return;

  const current = allItems[index]!;
  const neighbor = allItems[swapIndex]!;
  await db.update(FundItem).set({ priorityRank: neighbor.priorityRank }).where(eq(FundItem.id, current.id));
  await db.update(FundItem).set({ priorityRank: current.priorityRank }).where(eq(FundItem.id, neighbor.id));
}

/**
 * Reorders exactly the given items relative to EACH OTHER, leaving every
 * other item's rank (and thus every other category's own order) completely
 * untouched — critical now that `priorityRank` is one shared ranking space
 * across the whole board (see the schema-file comment), not reset per
 * category. Works by collecting the rank VALUES the given ids already hold,
 * sorting those values, then handing them back out in the new order — never
 * resetting to a dense 0..N-1, which would stomp on whatever other
 * categories' items happen to already occupy those same small numbers.
 * Called with one category's own item ids (`ItemsPanel`'s drag-reorder) this
 * permutes only that category's own slice of the order; called with every
 * item's id at once (Priority Mode's combined table) it's equivalent to a
 * full re-rank of the whole board.
 */
export async function reorderItems(orderedIds: string[]) {
  if (orderedIds.length === 0) return;
  const rows = await db.query.FundItem.findMany({
    where: inArray(FundItem.id, orderedIds),
    columns: { id: true, priorityRank: true },
  });
  const rankById = new Map(rows.map((r) => [r.id, r.priorityRank]));
  const sortedRanks = orderedIds
    .map((id) => rankById.get(id))
    .filter((rank): rank is number => rank != null)
    .sort((a, b) => a - b);
  for (let i = 0; i < orderedIds.length; i++) {
    await db.update(FundItem).set({ priorityRank: sortedRanks[i]! }).where(eq(FundItem.id, orderedIds[i]!));
  }
}

export async function createSharedFund(input: {
  name: string;
  amountMilliunits?: number | null;
  /** Set only by `syncSharedFundsFromYnab` — the YNAB category this fund mirrors. */
  ynabCategoryId?: string | null;
  applyToAll: boolean;
  categoryIds?: string[] | null;
  groupIds?: string[] | null;
  groupLimits?: Record<string, FundLimit> | null;
  categoryLimits?: Record<string, FundLimit> | null;
}) {
  const rank = await nextRank(await listSharedFunds());
  const categoryIds = input.applyToAll ? [] : (input.categoryIds ?? []);
  const groupIds = input.applyToAll ? [] : (input.groupIds ?? []);
  const [row] = await db
    .insert(SharedFund)
    .values({
      name: input.name,
      amountMilliunits: input.amountMilliunits ?? null,
      ynabCategoryId: input.ynabCategoryId ?? null,
      applyToAll: input.applyToAll,
      categoryIds: input.applyToAll ? null : categoryIds,
      groupIds: input.applyToAll ? null : groupIds,
      groupLimits: input.applyToAll ? null : sanitizeLimits(input.groupLimits, groupIds),
      categoryLimits: input.applyToAll ? null : sanitizeLimits(input.categoryLimits, categoryIds),
      priorityRank: rank,
    })
    .returning();
  return row;
}

/** Only scope/limits are ever client-editable — see `UpdateSharedFundSchema`'s doc comment. */
export async function updateSharedFund(
  id: string,
  input: {
    applyToAll: boolean;
    categoryIds?: string[] | null;
    groupIds?: string[] | null;
    groupLimits?: Record<string, FundLimit> | null;
    categoryLimits?: Record<string, FundLimit> | null;
  },
) {
  const categoryIds = input.applyToAll ? [] : (input.categoryIds ?? []);
  const groupIds = input.applyToAll ? [] : (input.groupIds ?? []);
  const [row] = await db
    .update(SharedFund)
    .set({
      applyToAll: input.applyToAll,
      categoryIds: input.applyToAll ? null : categoryIds,
      groupIds: input.applyToAll ? null : groupIds,
      groupLimits: input.applyToAll ? null : sanitizeLimits(input.groupLimits, groupIds),
      categoryLimits: input.applyToAll ? null : sanitizeLimits(input.categoryLimits, categoryIds),
    })
    .where(eq(SharedFund.id, id))
    .returning();
  return row;
}

export async function reorderSharedFunds(orderedIds: string[]) {
  for (let i = 0; i < orderedIds.length; i++) {
    await db.update(SharedFund).set({ priorityRank: i }).where(eq(SharedFund.id, orderedIds[i]!));
  }
}

/**
 * Real delete, plus the one manual-cleanup step real FK cascades can't do:
 * SharedFund is referenced from inside FundItem.dedicatedFundSplits' JSONB
 * keys, not a real FK column, so deleting a fund must strip its entry out of
 * every item that split dedicated funds toward it (and re-derive that item's
 * dedicatedFundsMilliunits total). Ported from WishingWell's
 * dropFundFromItemSplits.
 */
export async function deleteSharedFund(id: string) {
  const deleted = await db.delete(SharedFund).where(eq(SharedFund.id, id)).returning();
  const affected = await db.query.FundItem.findMany({ where: (item, { isNotNull }) => isNotNull(item.dedicatedFundSplits) });
  for (const item of affected) {
    if (!item.dedicatedFundSplits || !(id in item.dedicatedFundSplits)) continue;
    const rest = Object.fromEntries(Object.entries(item.dedicatedFundSplits).filter(([key]) => key !== id));
    const nextSplits = Object.keys(rest).length > 0 ? rest : null;
    await db
      .update(FundItem)
      .set({ dedicatedFundSplits: nextSplits, dedicatedFundsMilliunits: splitsTotal(nextSplits) })
      .where(eq(FundItem.id, item.id));
  }
  return deleted;
}

/**
 * Reconciles `shared_fund` rows against the exact YNAB "Savings" category
 * group in our own cached snapshot (never calls YNAB itself — see
 * `services/ynab-cache.ts`; this only reads the DB-side cache). One shared
 * fund per non-hidden category in that group: `name`/`amountMilliunits`
 * (from the category's available balance) are overwritten to match on every
 * call, while a fund's own config (`applyToAll`, scope, limits,
 * `priorityRank`) is left untouched for existing rows. A category that's
 * been removed/hidden/moved out of the group has its mirrored fund deleted
 * (via `deleteSharedFund`, which also cleans up item `dedicatedFundSplits`
 * referencing it). No-ops until the cache has been fetched at least once,
 * so a cold cache never wipes out funds from a stale read.
 */
export async function syncSharedFundsFromYnab() {
  const snapshot = await getCachedCategories();
  if (!snapshot) return;

  const fundsGroup = snapshot.categoryGroups.find((g) => g.name.trim() === FUNDS_GROUP_NAME);
  const ynabCategories = (fundsGroup?.categories ?? []).filter((c) => !c.hidden);

  const existing = await listSharedFunds();
  const existingByYnabId = new Map(
    existing
      .filter((f): f is typeof f & { ynabCategoryId: string } => f.ynabCategoryId != null)
      .map((f) => [f.ynabCategoryId, f]),
  );
  const seenYnabIds = new Set<string>();

  for (const category of ynabCategories) {
    seenYnabIds.add(category.id);
    const row = existingByYnabId.get(category.id);
    if (row) {
      if (row.name !== category.name || row.amountMilliunits !== category.balance) {
        await db
          .update(SharedFund)
          .set({ name: category.name, amountMilliunits: category.balance })
          .where(eq(SharedFund.id, row.id));
      }
    } else {
      await createSharedFund({
        name: category.name,
        amountMilliunits: category.balance,
        applyToAll: true,
        ynabCategoryId: category.id,
      });
    }
  }

  for (const row of existing) {
    if (row.ynabCategoryId && !seenYnabIds.has(row.ynabCategoryId)) {
      await deleteSharedFund(row.id);
    }
  }
}

// --- Board assembly ----------------------------------------------------------
// The single computed view-model the web page renders. WishingWell computed
// this inline in its RSC; here it's one tRPC query (`fundExchange.board.get`)
// the client invalidates after almost every mutation.

export async function getBoardData() {
  await syncSharedFundsFromYnab();

  const [groups, categories, items, sharedFunds] = await Promise.all([
    listGroups(),
    listCategories(),
    listItems(),
    listSharedFunds(),
  ]);

  const itemsByCategory = new Map<string, typeof items>();
  for (const item of items) {
    const bucket = itemsByCategory.get(item.categoryId);
    if (bucket) bucket.push(item);
    else itemsByCategory.set(item.categoryId, [item]);
  }

  function categoryItems(categoryId: string) {
    return itemsByCategory.get(categoryId) ?? [];
  }

  function categoryDedicatedTotal(categoryId: string): number {
    return categoryItems(categoryId).reduce((sum, item) => sum + (item.dedicatedFundsMilliunits ?? 0), 0);
  }

  // Shared funds can only be spent once, so purchasing power is computed in one
  // pass over every category in display order (groups, then ungrouped), not per category.
  const displayOrder = [
    ...groups.flatMap((g) => categories.filter((c) => c.groupId === g.id)),
    ...categories.filter((c) => c.groupId == null || !groups.some((g) => g.id === c.groupId)),
  ];
  const powerByCategory = summarizePurchasingPowerLedger(
    displayOrder.map((c) => ({
      category: c,
      oneItem: c.oneItem,
      bundle: c.bundle,
      items: categoryItems(c.id).map((r) => ({
        id: r.id,
        priceMilliunits: r.priceMilliunits,
        dedicatedFundsMilliunits: r.dedicatedFundsMilliunits,
        priorityRank: r.priorityRank,
      })),
    })),
    sharedFunds,
    new Map(sharedFunds.map((f) => [f.id, fundItemDrainTotal(f, items)])),
  );

  // Same global 1-based position Priority Mode shows (items arrive sorted by priorityRank).
  const priorityPositionById = new Map(items.map((item, i) => [item.id, i + 1]));

  function buildCategory(category: (typeof categories)[number]) {
    const rows = categoryItems(category.id);
    const dedicatedTotal = categoryDedicatedTotal(category.id);
    const breakdown = categoryFundBreakdown(category, dedicatedTotal, sharedFunds);
    const purchasingPower = powerByCategory.get(category.id)!;
    const draws = computeItemFundDraws(
      rows.map((r) => ({ id: r.id, priceMilliunits: r.priceMilliunits, dedicatedFundsMilliunits: r.dedicatedFundsMilliunits, priorityRank: r.priorityRank })),
      breakdown,
      category.oneItem,
    );
    const itemsTotal = itemsValue(rows, category.oneItem);
    return {
      ...category,
      itemCount: rows.length,
      dedicatedTotal,
      nonDedicated: breakdown.nonDedicated,
      itemsTotal,
      purchasingPower,
      items: rows.map((item) => ({
        ...item,
        priorityPosition: priorityPositionById.get(item.id) ?? 0,
        fundDraw: draws.get(item.id) ?? null,
      })),
    };
  }

  const builtCategories = categories.map(buildCategory);
  const categoriesByGroup = new Map<string | null, typeof builtCategories>();
  for (const category of builtCategories) {
    const bucket = categoriesByGroup.get(category.groupId);
    if (bucket) bucket.push(category);
    else categoriesByGroup.set(category.groupId, [category]);
  }

  function sumPower(cats: typeof builtCategories) {
    return cats.reduce(
      (acc, c) => ({
        mostExpensive: acc.mostExpensive + c.purchasingPower.mostExpensive.count,
        maxItems: acc.maxItems + c.purchasingPower.maxItems.count,
        priority: acc.priority + c.purchasingPower.priority.count,
      }),
      { mostExpensive: 0, maxItems: 0, priority: 0 },
    );
  }

  const builtGroups = groups.map((group) => {
    const groupCategories = categoriesByGroup.get(group.id) ?? [];
    const groupItems = groupCategories.flatMap((c) => c.items);
    return {
      ...group,
      categories: groupCategories,
      itemCount: groupItems.length,
      dedicatedTotal: groupItems.reduce((sum, item) => sum + (item.dedicatedFundsMilliunits ?? 0), 0),
      nonDedicated: groupSharedPoolTotal(group, sharedFunds),
      itemsTotal: groupCategories.reduce((sum, c) => sum + c.itemsTotal, 0),
      purchasingPower: sumPower(groupCategories),
    };
  });

  const ungroupedCategories = categoriesByGroup.get(null) ?? [];

  const builtSharedFunds = sharedFunds.map((fund) => {
    const dedicatedTotal = fundDedicatedTotal(fund);
    const itemDrainTotal = fundItemDrainTotal(fund, items);
    const allocated = dedicatedTotal + itemDrainTotal;
    return {
      ...fund,
      dedicatedTotal,
      itemDrainTotal,
      allocated,
      remaining: (fund.amountMilliunits ?? 0) - allocated,
      remainingAfterLimitsOnly: fundRemaining(fund),
    };
  });

  const totals = sumPower(builtCategories);

  return {
    groups: builtGroups,
    ungroupedCategories,
    sharedFunds: builtSharedFunds,
    totals,
  };
}
