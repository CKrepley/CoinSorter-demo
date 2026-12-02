import type { FundLimit } from "@coinsorter/db/schema";

/**
 * Pure fund-math functions ported from WishingWell_v2's "purchasingPower.ts"
 * and the free calculation functions in its dashboard-board.tsx. No `ctx.db`
 * anywhere in this file — plain data in, plain data out, everything in
 * milliunits (integers, so no float-rounding concerns). See PLAN.md /
 * HANDOFF.md's Fund Exchange section for the source-of-truth rules this
 * encodes; the comments below call out the ones that are easy to get
 * backwards in a rewrite.
 */

export interface FundBreakdown {
  dedicated: number;
  nonDedicated: number;
}

export interface SharedFundLike {
  id: string;
  amountMilliunits: number | null;
  applyToAll: boolean;
  categoryIds: string[] | null;
  groupIds: string[] | null;
  groupLimits: Record<string, FundLimit> | null;
  categoryLimits: Record<string, FundLimit> | null;
}

export interface CategoryLike {
  id: string;
  groupId: string | null;
}

export interface GroupLike {
  id: string;
}

export interface ItemLike {
  id: string;
  priceMilliunits: number | null;
  dedicatedFundsMilliunits: number | null;
  priorityRank: number;
}

/** A limit's milliunit value, clamped to the fund's own amount. */
export function resolveLimitAmount(limit: FundLimit, fundAmount: number): number {
  const raw = limit.type === "fixed" ? limit.value : (fundAmount * limit.value) / 100;
  return Math.max(0, Math.min(raw, fundAmount));
}

/** Total dedicated (carved out via groupLimits/categoryLimits) across a fund's whole scope. */
export function fundDedicatedTotal(fund: SharedFundLike): number {
  const amount = fund.amountMilliunits ?? 0;
  const groupTotal = Object.values(fund.groupLimits ?? {}).reduce(
    (sum, l) => sum + resolveLimitAmount(l, amount),
    0,
  );
  const categoryTotal = Object.values(fund.categoryLimits ?? {}).reduce(
    (sum, l) => sum + resolveLimitAmount(l, amount),
    0,
  );
  return groupTotal + categoryTotal;
}

/** What's left of a fund after every dedicated slice — flows in full to every non-dedicated entity in scope. */
export function fundRemaining(fund: SharedFundLike): number {
  return Math.max(0, (fund.amountMilliunits ?? 0) - fundDedicatedTotal(fund));
}

/** Sum of every item's own dedicatedFundSplits entry for this fund specifically. */
export function fundItemDrainTotal(
  fund: SharedFundLike,
  items: { dedicatedFundSplits: Record<string, number> | null }[],
): number {
  return items.reduce((sum, item) => sum + (item.dedicatedFundSplits?.[fund.id] ?? 0), 0);
}

/**
 * A category's own dedicated total (a pure rollup of its items' own
 * dedicatedFundsMilliunits — categories have no settable fund of their own)
 * plus its non-dedicated shared-fund pool: the sum, over every in-scope
 * shared fund, of either the fund's full amount (applyToAll), the fund's
 * limit for this category — falling through to its group's limit if the
 * category has none of its own — or the fund's non-dedicated remainder if
 * no limit applies at all.
 */
export function categoryFundBreakdown(
  category: CategoryLike,
  categoryDedicatedTotal: number,
  sharedFunds: SharedFundLike[],
): FundBreakdown {
  let nonDedicated = 0;
  for (const fund of sharedFunds) {
    if (fund.applyToAll) {
      nonDedicated += fund.amountMilliunits ?? 0;
      continue;
    }
    const inScope =
      (fund.categoryIds ?? []).includes(category.id) ||
      (category.groupId != null && (fund.groupIds ?? []).includes(category.groupId));
    if (!inScope) continue;
    const limit =
      fund.categoryLimits?.[category.id] ??
      (category.groupId ? fund.groupLimits?.[category.groupId] : undefined);
    nonDedicated += limit ? resolveLimitAmount(limit, fund.amountMilliunits ?? 0) : fundRemaining(fund);
  }
  return { dedicated: categoryDedicatedTotal, nonDedicated };
}

/** A group's own shared pool total — every shared fund that applies to the group (applyToAll or listed in groupIds). */
export function groupSharedPoolTotal(group: GroupLike, sharedFunds: SharedFundLike[]): number {
  let nonDedicated = 0;
  for (const fund of sharedFunds) {
    if (fund.applyToAll) {
      nonDedicated += fund.amountMilliunits ?? 0;
      continue;
    }
    if (!(fund.groupIds ?? []).includes(group.id)) continue;
    const limit = fund.groupLimits?.[group.id];
    nonDedicated += limit ? resolveLimitAmount(limit, fund.amountMilliunits ?? 0) : fundRemaining(fund);
  }
  return nonDedicated;
}

/**
 * The total money available to a category's/group's items, dedicated and
 * non-dedicated combined, once every item's own dedicatedFundsMilliunits has
 * been set aside out of it first. From an item's perspective the parent's
 * own dedicated tier isn't special — it's just more of the same pool.
 */
function totalPool(fund: FundBreakdown, totalItemDedicated: number): number {
  return Math.max(0, fund.dedicated + fund.nonDedicated - totalItemDedicated);
}

export interface PurchasingPowerResult {
  count: number;
  includedIds: string[];
}

export interface PurchasingPowerSummary {
  mostExpensive: PurchasingPowerResult;
  maxItems: PurchasingPowerResult;
  priority: PurchasingPowerResult;
}

export type PurchasingPowerFilterKey = keyof PurchasingPowerSummary;

/**
 * Greedy "skip but keep going" allocator: walks every item in the given sort
 * order; an item that doesn't fit in what's left is SKIPPED, not a stopping
 * point — the loop keeps going and still includes any cheaper items later in
 * the order that do fit. Do not turn this into a `break` on the first miss.
 */
function greedySkipContinue(
  sortedItems: ItemLike[],
  pool: number,
  maxPicks = Infinity,
): PurchasingPowerResult {
  let remaining = pool;
  const includedIds: string[] = [];
  for (const item of sortedItems) {
    if (includedIds.length >= maxPicks) break;
    if (item.priceMilliunits == null) continue;
    const shortfall = Math.max(0, item.priceMilliunits - (item.dedicatedFundsMilliunits ?? 0));
    if (shortfall <= remaining) {
      includedIds.push(item.id);
      remaining -= shortfall;
    }
  }
  return { count: includedIds.length, includedIds };
}

/**
 * In a "pick one" (`oneItem`) category the items are alternatives, so their
 * dedicated funds are one shared pool any of them can draw on in full, rather
 * than each item's own slice. Returns the items with that pooled amount as
 * every item's effective dedicated funds, plus the pool's total (counted once,
 * not once per item). A normal category passes through unchanged.
 */
function withPooledDedicated(items: ItemLike[], oneItem: boolean): { items: ItemLike[]; totalDedicated: number } {
  const totalDedicated = items.reduce((sum, item) => sum + (item.dedicatedFundsMilliunits ?? 0), 0);
  if (!oneItem) return { items, totalDedicated };
  return { items: items.map((item) => ({ ...item, dedicatedFundsMilliunits: totalDedicated })), totalDedicated };
}

/**
 * Runs the greedy allocator three independent times against the SAME pool
 * value, each with a different sort order — these are independent "what if"
 * projections, not sequential/cumulative draws against each other. For a
 * `oneItem` category each run picks at most one item (the first, in that sort
 * order, that's affordable), since only one will ever be bought.
 */
export function summarizePurchasingPower(
  rawItems: ItemLike[],
  fund: FundBreakdown,
  oneItem = false,
): PurchasingPowerSummary {
  const { items, totalDedicated } = withPooledDedicated(rawItems, oneItem);
  const pool = totalPool(fund, totalDedicated);
  const maxPicks = oneItem ? 1 : Infinity;
  return {
    mostExpensive: greedySkipContinue(
      [...items].sort((a, b) => (b.priceMilliunits ?? -1) - (a.priceMilliunits ?? -1)),
      pool,
      maxPicks,
    ),
    maxItems: greedySkipContinue(
      [...items].sort((a, b) => (a.priceMilliunits ?? Number.MAX_VALUE) - (b.priceMilliunits ?? Number.MAX_VALUE)),
      pool,
      maxPicks,
    ),
    priority: greedySkipContinue([...items].sort((a, b) => a.priorityRank - b.priorityRank), pool, maxPicks),
  };
}

/** One category's inputs to the cross-category ledger run, in display order. */
export interface LedgerCategory {
  category: CategoryLike;
  items: ItemLike[];
  oneItem: boolean;
  /** All-or-nothing: the category's items are bought together as one unit, or not at all. */
  bundle?: boolean;
}

/** What one shared fund can contribute to one category, before the ledger caps it (mirrors categoryFundBreakdown, fund by fund). */
function fundShareFor(category: CategoryLike, fund: SharedFundLike): number {
  if (fund.applyToAll) return fund.amountMilliunits ?? 0;
  const inScope =
    (fund.categoryIds ?? []).includes(category.id) ||
    (category.groupId != null && (fund.groupIds ?? []).includes(category.groupId));
  if (!inScope) return 0;
  const limit =
    fund.categoryLimits?.[category.id] ?? (category.groupId ? fund.groupLimits?.[category.groupId] : undefined);
  return limit ? resolveLimitAmount(limit, fund.amountMilliunits ?? 0) : fundRemaining(fund);
}

/**
 * Purchasing power across the WHOLE item set, spending each shared fund only
 * once. For each filter the items of every category are put in ONE global
 * order and walked greedily (skip-but-continue): an item is taken when its
 * shortfall — price minus its own dedicated funds — fits in what its category
 * can still draw from the shared funds, and that amount is then deducted
 * from those funds for every item after it.
 *
 *  - mostExpensive: price descending.
 *  - maxItems: price ascending (as many items as possible for the least money).
 *  - priority: the global priorityRank list.
 * Equal prices fall back to the global priorityRank. A `oneItem` category
 * yields at most one pick. Each filter is its own what-if with a fresh ledger.
 * `itemDrains` is money already carved out of a fund by items' own dedicated
 * splits, which is therefore not spendable twice.
 */
export function summarizePurchasingPowerLedger(
  entries: LedgerCategory[],
  sharedFunds: SharedFundLike[],
  itemDrains: Map<string, number>,
): Map<string, PurchasingPowerSummary> {
  const byPriority = (a: ItemLike, b: ItemLike) => a.priorityRank - b.priorityRank;
  const sorters: Record<PurchasingPowerFilterKey, (a: ItemLike, b: ItemLike) => number> = {
    mostExpensive: (a, b) => (b.priceMilliunits ?? -1) - (a.priceMilliunits ?? -1) || byPriority(a, b),
    maxItems: (a, b) =>
      (a.priceMilliunits ?? Number.MAX_VALUE) - (b.priceMilliunits ?? Number.MAX_VALUE) || byPriority(a, b),
    priority: byPriority,
  };

  const out = new Map<string, PurchasingPowerSummary>();
  // A "unit" is what gets bought in one go: a single item, or — for a bundle
  // category — all of its items together (priced as their sum, ranked by the
  // best-ranked item in it).
  type Unit = ItemLike & { ids: string[] };
  const flat: { item: Unit; entry: LedgerCategory; dedicated: number }[] = [];
  for (const entry of entries) {
    out.set(entry.category.id, {
      mostExpensive: { count: 0, includedIds: [] },
      maxItems: { count: 0, includedIds: [] },
      priority: { count: 0, includedIds: [] },
    });
    if (entry.bundle) {
      if (entry.items.length === 0) continue;
      const dedicated = entry.items.reduce((sum, i) => sum + (i.dedicatedFundsMilliunits ?? 0), 0);
      flat.push({
        item: {
          id: entry.items[0]!.id,
          ids: entry.items.map((i) => i.id),
          priceMilliunits: entry.items.reduce((sum, i) => sum + (i.priceMilliunits ?? 0), 0),
          dedicatedFundsMilliunits: dedicated,
          priorityRank: Math.min(...entry.items.map((i) => i.priorityRank)),
        },
        entry,
        dedicated,
      });
      continue;
    }
    const { items } = withPooledDedicated(entry.items, entry.oneItem);
    for (const item of items) {
      flat.push({ item: { ...item, ids: [item.id] }, entry, dedicated: item.dedicatedFundsMilliunits ?? 0 });
    }
  }
  // Each category's per-fund ceiling, from its limits / scope.
  const shares = new Map(
    entries.map((e) => [e.category.id, new Map(sharedFunds.map((f) => [f.id, fundShareFor(e.category, f)]))]),
  );

  for (const key of Object.keys(sorters) as PurchasingPowerFilterKey[]) {
    const left = new Map(
      sharedFunds.map((f) => [f.id, Math.max(0, (f.amountMilliunits ?? 0) - (itemDrains.get(f.id) ?? 0))]),
    );
    const usedByCategory = new Map<string, Map<string, number>>();
    const pickedOneItem = new Set<string>();
    const sorted = [...flat].sort((a, b) => sorters[key](a.item, b.item));

    for (const { item, entry, dedicated } of sorted) {
      const catId = entry.category.id;
      if (item.priceMilliunits == null) continue;
      if (entry.oneItem && pickedOneItem.has(catId)) continue;
      const used = usedByCategory.get(catId) ?? new Map<string, number>();
      const available = sharedFunds.map((f) => ({
        id: f.id,
        amount: Math.max(
          0,
          Math.min((shares.get(catId)?.get(f.id) ?? 0) - (used.get(f.id) ?? 0), left.get(f.id) ?? 0),
        ),
      }));
      const pool = available.reduce((sum, a) => sum + a.amount, 0);
      let shortfall = Math.max(0, item.priceMilliunits - dedicated);
      if (shortfall > pool) continue;

      for (const a of available) {
        if (shortfall <= 0) break;
        const take = Math.min(a.amount, shortfall);
        left.set(a.id, (left.get(a.id) ?? 0) - take);
        used.set(a.id, (used.get(a.id) ?? 0) + take);
        shortfall -= take;
      }
      usedByCategory.set(catId, used);
      if (entry.oneItem) pickedOneItem.add(catId);
      const result = out.get(catId)![key];
      result.includedIds.push(...item.ids);
      result.count += item.ids.length;
    }
  }
  return out;
}

/** What a category's items add to an "items value" total: the sum of every item's price, or — for a `oneItem` category, where only one will be bought — just its most expensive item. */
export function itemsValue(items: { priceMilliunits: number | null }[], oneItem: boolean): number {
  const prices = items.map((item) => item.priceMilliunits ?? 0);
  return oneItem ? Math.max(0, ...prices) : prices.reduce((sum, p) => sum + p, 0);
}

export interface ItemFundDraw {
  dedicated: number;
  shared: number;
}

/**
 * Each item's actual (partial, non-all-or-nothing) draw for the fund-bar
 * display. Every item draws independently against the SAME STATIC pool
 * value — the pool is never decremented across items, so two items can both
 * report drawing the full pool amount. This deliberately does not sum to
 * the pool across items; do not "fix" it into a running ledger.
 */
export function computeItemFundDraws(
  rawItems: ItemLike[],
  fund: FundBreakdown,
  oneItem = false,
): Map<string, ItemFundDraw> {
  const { items, totalDedicated } = withPooledDedicated(rawItems, oneItem);
  const pool = totalPool(fund, totalDedicated);
  const draws = new Map<string, ItemFundDraw>();
  for (const item of items) {
    if (item.priceMilliunits == null) continue;
    const ownDedicated = Math.max(0, Math.min(item.priceMilliunits, item.dedicatedFundsMilliunits ?? 0));
    const shortfall = Math.max(0, item.priceMilliunits - ownDedicated);
    const fromPool = Math.min(shortfall, pool);
    draws.set(item.id, { dedicated: ownDedicated, shared: fromPool });
  }
  return draws;
}

/** The dedicatedFundsMilliunits total a set of splits represents — keep the two in sync. Sums to zero -> null, not 0. */
export function splitsTotal(splits: Record<string, number> | null | undefined): number | null {
  const total = Object.values(splits ?? {}).reduce((sum, value) => sum + (value || 0), 0);
  return total || null;
}

/** Drops any limit entries whose key isn't among the fund's actual scope IDs, or is empty. */
export function sanitizeLimits(
  limits: Record<string, FundLimit> | null | undefined,
  scopeIds: string[],
): Record<string, FundLimit> | null {
  if (!limits) return null;
  const scoped = new Set(scopeIds);
  const cleaned = Object.fromEntries(Object.entries(limits).filter(([id]) => scoped.has(id)));
  return Object.keys(cleaned).length > 0 ? cleaned : null;
}
