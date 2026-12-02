import * as FileSystem from "expo-file-system/legacy";
import { requestWidgetUpdate } from "react-native-android-widget";

import { ExchangeWidget } from "./ExchangeWidget";
import type { FilterKey, ViewMode } from "./exchange-widget-filter-store";
import {
  getSelectedFilter,
  getTransparentBackground,
  getViewingItemId,
  getViewMode,
  setViewingItemId,
} from "./exchange-widget-filter-store";
import type { ThumbUri } from "./thumbnail-cache";
import { cacheThumbnails, resolveThumbnails } from "./thumbnail-cache";
import { widgetTrpc } from "./widget-trpc-client";

/** Same fixed palette as the web Exchange page's group colors
 * (apps/web/.../exchange/_lib/colors.ts), copied locally — used only as a
 * placeholder tile color for items with no `imageUrl`. */
const GROUP_COLORS = [
  "#2A2438",
  "#1F3A2E",
  "#2E2A1A",
  "#1A2A38",
  "#3A1A2A",
  "#243A3A",
];

function groupColor(index: number): `#${string}` {
  const i =
    ((index % GROUP_COLORS.length) + GROUP_COLORS.length) % GROUP_COLORS.length;
  return (GROUP_COLORS[i] ?? "#2A2438") as `#${string}`;
}

export interface WishlistItem {
  id: string;
  name: string;
  imageUrl: string | null;
  /** The on-device copy of `imageUrl` (see thumbnail-cache.ts) — what the
   * widget actually draws. Null until the first download lands. */
  thumbUri: ThumbUri | null;
  placeholderColor: `#${string}`;
  selectedForPurchase: boolean;
  /** Board-wide rank (one shared ranking space across every category) —
   * what "Priority" view sorts the combined list by. */
  priorityRank: number;
}

export interface WishlistCategory {
  id: string;
  name: string;
  items: WishlistItem[];
}

export interface WishlistGroup {
  id: string;
  name: string;
  categories: WishlistCategory[];
}

export interface SavingsTableRow {
  id: string;
  name: string;
  amount: string;
  allocated: string;
  remaining: string;
  remainingNegative: boolean;
}

/** The Exchange page's shared funds — the categories under the YNAB
 * "Savings" group — pre-formatted for the widget's top table. `total` is
 * only set when there's more than one fund. */
export interface SavingsTable {
  rows: SavingsTableRow[];
  total: Omit<SavingsTableRow, "id" | "name"> | null;
}

/** What the widget's in-place item detail view shows — the same facts as the
 * app's read-only item screen (image, name, price, "Group / Category", and
 * whether it's on the list). */
export interface ItemDetail {
  id: string;
  name: string;
  imageUrl: string | null;
  thumbUri: ThumbUri | null;
  placeholderColor: `#${string}`;
  price: string;
  category: string | null;
  onList: boolean;
}

/** Every item currently marked "getting this" — across the whole board,
 * regardless of any active filter or view — with its combined price,
 * pre-formatted for the widget's footer row. */
export interface SelectedSummary {
  count: number;
  total: string;
}

export interface ExchangeWidgetData {
  totals: { mostExpensive: number; maxItems: number; priority: number };
  activeFilter: FilterKey | null;
  viewMode: ViewMode;
  /** Widget setting — see `getTransparentBackground`. */
  transparentBackground: boolean;
  groups: WishlistGroup[];
  ungrouped: WishlistCategory[];
  /** Every item across every group/category, sorted by `priorityRank` —
   * what "Priority" view renders. */
  priorityItems: WishlistItem[];
  /** Null when there are no shared funds (no "Savings" group categories). */
  savings: SavingsTable | null;
  selected: SelectedSummary;
  /** Non-null while the widget is showing an item's in-place detail view. */
  detail: ItemDetail | null;
}

/** Same formatting as the app's `formatMilliunits` (section-chrome.tsx). */
function formatMilliunits(m: number): string {
  return (m / 1000).toLocaleString(undefined, {
    style: "currency",
    currency: "USD",
  });
}

type Board = Awaited<ReturnType<typeof widgetTrpc.fundExchange.board.get.query>>;
type BoardSharedFund = Board["sharedFunds"][number];
type BoardCategory = Board["ungroupedCategories"][number];

// --- Board cache -------------------------------------------------------------
// The last board the widget fetched, kept on disk (the headless task handler
// has no live state between taps). Taps redraw from this immediately and only
// then talk to the network, so the widget never waits on a round trip just to
// show a change it already knows the result of.

const BOARD_FILE_URI = `${FileSystem.documentDirectory}exchange-widget-board.json`;

export async function loadCachedBoard(): Promise<Board | null> {
  try {
    return JSON.parse(
      await FileSystem.readAsStringAsync(BOARD_FILE_URI),
    ) as Board;
  } catch {
    return null;
  }
}

export async function saveCachedBoard(board: Board): Promise<void> {
  try {
    await FileSystem.writeAsStringAsync(BOARD_FILE_URI, JSON.stringify(board));
  } catch {
    // Best-effort — the next fetch rewrites it.
  }
}

/** Fetches the live board and refreshes the on-disk cache. */
export async function fetchBoard(): Promise<Board> {
  const board = await widgetTrpc.fundExchange.board.get.query();
  await saveCachedBoard(board);
  return board;
}

// --- Shaping the board for the widget ---------------------------------------

/** Mirrors the web Exchange page's shared-funds panel (Fund Amount /
 * Allocated / Remaining per fund), plus a totals row like the app's
 * Exchange summary card. */
function buildSavingsTable(funds: BoardSharedFund[]): SavingsTable | null {
  if (funds.length === 0) return null;
  const amountOf = (f: BoardSharedFund) => f.amountMilliunits ?? 0;
  const totalAmount = funds.reduce((sum, f) => sum + amountOf(f), 0);
  const totalAllocated = funds.reduce((sum, f) => sum + f.allocated, 0);
  const totalRemaining = totalAmount - totalAllocated;
  return {
    rows: funds.map((f) => ({
      id: f.id,
      name: f.name,
      amount: formatMilliunits(amountOf(f)),
      allocated: formatMilliunits(f.allocated),
      remaining: formatMilliunits(f.remaining),
      remainingNegative: f.remaining < 0,
    })),
    total:
      funds.length > 1
        ? {
            amount: formatMilliunits(totalAmount),
            allocated: formatMilliunits(totalAllocated),
            remaining: formatMilliunits(totalRemaining),
            remainingNegative: totalRemaining < 0,
          }
        : null,
  };
}

function allBoardCategories(board: Board): BoardCategory[] {
  return [
    ...board.groups.flatMap((group) => group.categories),
    ...board.ungroupedCategories,
  ];
}

function allBoardItems(board: Board) {
  return allBoardCategories(board).flatMap((category) => category.items);
}

function buildCategory(
  category: BoardCategory,
  activeFilter: FilterKey | null,
  fallbackColorIndex: number,
  thumbs: Map<string, ThumbUri>,
): WishlistCategory {
  // With a filter on, only items inside its reach exist as far as the widget
  // is concerned — everything else is hidden, and the callers then drop any
  // category/group this leaves empty (their existing `items.length > 0`
  // filters), so no empty headings or half-visible rows are left behind.
  const includedIds = activeFilter
    ? new Set(category.purchasingPower[activeFilter].includedIds)
    : null;
  return {
    id: category.id,
    name: category.name,
    items: [...category.items]
      .filter((item) => !includedIds || includedIds.has(item.id))
      .sort((a, b) => a.priorityRank - b.priorityRank)
      .map((item) => ({
        id: item.id,
        name: item.name,
        imageUrl: item.imageUrl,
        thumbUri: item.imageUrl ? (thumbs.get(item.imageUrl) ?? null) : null,
        placeholderColor: groupColor(category.colorIndex ?? fallbackColorIndex),
        selectedForPurchase: item.selectedForPurchase,
        priorityRank: item.priorityRank,
      })),
  };
}

interface WidgetState {
  activeFilter: FilterKey | null;
  viewMode: ViewMode;
  transparentBackground: boolean;
  viewingId: string | null;
}

async function loadWidgetState(): Promise<WidgetState> {
  const [activeFilter, viewMode, transparentBackground, viewingId] =
    await Promise.all([
      getSelectedFilter(),
      getViewMode(),
      getTransparentBackground(),
      getViewingItemId(),
    ]);
  return { activeFilter, viewMode, transparentBackground, viewingId };
}

/** Pure board → widget-data shaping: no network, no storage. */
function shapeBoard(
  board: Board,
  { activeFilter, viewMode, transparentBackground, viewingId }: WidgetState,
  thumbs: Map<string, ThumbUri>,
): ExchangeWidgetData {
  const groups = board.groups
    .map((group, groupIndex) => ({
      id: group.id,
      name: group.name,
      categories: group.categories
        .map((category) =>
          buildCategory(category, activeFilter, groupIndex, thumbs),
        )
        .filter((category) => category.items.length > 0),
    }))
    .filter((group) => group.categories.length > 0);

  const ungrouped = board.ungroupedCategories
    .map((category, index) =>
      buildCategory(category, activeFilter, index, thumbs),
    )
    .filter((category) => category.items.length > 0);

  // Selected summary comes from the full board, not the (possibly filtered)
  // lists above — a filter only hides rows, it doesn't change what's selected.
  const selectedItems = allBoardItems(board).filter(
    (item) => item.selectedForPurchase,
  );
  const selected: SelectedSummary = {
    count: selectedItems.length,
    total: formatMilliunits(
      selectedItems.reduce((sum, item) => sum + (item.priceMilliunits ?? 0), 0),
    ),
  };

  const priorityItems = [
    ...groups.flatMap((group) =>
      group.categories.flatMap((category) => category.items),
    ),
    ...ungrouped.flatMap((category) => category.items),
  ].sort((a, b) => a.priorityRank - b.priorityRank);

  return {
    totals: board.totals,
    activeFilter,
    viewMode,
    transparentBackground,
    groups,
    ungrouped,
    priorityItems,
    savings: buildSavingsTable(board.sharedFunds),
    selected,
    detail: viewingId ? buildItemDetail(board, viewingId, thumbs) : null,
  };
}

/** Looks the item up across the whole board (ignoring any active filter, so a
 * filter change can't make an open item vanish) and shapes it like the app's
 * item screen. Null if it no longer exists. */
function buildItemDetail(
  board: Board,
  itemId: string,
  thumbs: Map<string, ThumbUri>,
): ItemDetail | null {
  const locations = [
    ...board.groups.flatMap((group, groupIndex) =>
      group.categories.map((category) => ({
        category,
        label: `${group.name} / ${category.name}`,
        colorIndex: category.colorIndex ?? groupIndex,
      })),
    ),
    ...board.ungroupedCategories.map((category, index) => ({
      category,
      label: category.name,
      colorIndex: category.colorIndex ?? index,
    })),
  ];
  for (const { category, label, colorIndex } of locations) {
    const item = category.items.find((i) => i.id === itemId);
    if (!item) continue;
    return {
      id: item.id,
      name: item.name,
      imageUrl: item.imageUrl,
      thumbUri: item.imageUrl ? (thumbs.get(item.imageUrl) ?? null) : null,
      placeholderColor: groupColor(colorIndex),
      price:
        item.priceMilliunits != null
          ? formatMilliunits(item.priceMilliunits)
          : "No price set",
      category: label,
      onList: item.selectedForPurchase,
    };
  }
  return null;
}

function boardImageUrls(board: Board): string[] {
  return allBoardItems(board).flatMap((item) =>
    item.imageUrl ? [item.imageUrl] : [],
  );
}

/**
 * Shapes a board for `ExchangeWidget`: three filter-toggle counts (the
 * "$"/"#"/"★" capsules, mirroring the web page), plus the wishlist itself
 * organized the same way the board is — by group, then by category — rather
 * than a single flattened list. Reads only local state (the persisted
 * filter/view/detail/background settings and the on-device thumbnails), so
 * it's instant; the board itself comes from `fetchBoard` or the cache.
 */
export async function buildExchangeWidgetData(
  board: Board,
): Promise<ExchangeWidgetData> {
  const [state, thumbs] = await Promise.all([
    loadWidgetState(),
    resolveThumbnails(boardImageUrls(board)),
  ]);
  const data = shapeBoard(board, state, thumbs);
  if (state.viewingId && !data.detail) {
    // The open item no longer exists — clear the stale "open item" state so
    // the widget can't get stuck on a blank detail view.
    await setViewingItemId(null);
  }
  return data;
}

/** Fetches Exchange board data and shapes it for `ExchangeWidget`. Shared by
 * the headless widget-task-handler and by the app's quick-add/edit screens
 * (via `requestWidgetUpdate`) so both call the exact same logic. */
export async function fetchExchangeWidgetData(): Promise<ExchangeWidgetData> {
  return buildExchangeWidgetData(await fetchBoard());
}

/** Downloads any of the board's item images that aren't stored on the device
 * yet. Returns whether anything new landed (i.e. a redraw would show it). */
export function syncThumbnails(board: Board): Promise<boolean> {
  return cacheThumbnails(boardImageUrls(board));
}

// --- Selection: local (instant) + server (follows) --------------------------
// Selection never feeds back into anything else the widget shows (fund
// draws, purchasing-power ids and totals don't depend on it), so the result
// of a tap is fully known up front: apply it to the cached board, redraw, and
// only then tell the server — no refetch needed unless the server call fails.

export function setItemSelectedLocally(
  board: Board,
  itemId: string,
  selected: boolean,
): void {
  for (const item of allBoardItems(board)) {
    if (item.id === itemId) item.selectedForPurchase = selected;
  }
}

/**
 * Turning a filter button ON doesn't just narrow the list — like the web
 * page's `applySelectionFor` (and the app's Exchange tab), it *applies* the
 * selection: every item inside the filter's reach across every
 * group/category gets selected, every other item gets deselected.
 */
export function selectionForFilter(
  board: Board,
  key: FilterKey,
): { includedIds: string[]; excludedIds: string[] } {
  const includedIds: string[] = [];
  const excludedIds: string[] = [];
  for (const category of allBoardCategories(board)) {
    const included = new Set(category.purchasingPower[key].includedIds);
    for (const item of category.items) {
      (included.has(item.id) ? includedIds : excludedIds).push(item.id);
    }
  }
  return { includedIds, excludedIds };
}

/** Turning a filter OFF (or the footer's "Clear"): deselect every
 * currently-selected item. Same shape as the filter-on case, with nothing
 * included. */
export function selectionForClear(board: Board): {
  includedIds: string[];
  excludedIds: string[];
} {
  return {
    includedIds: [],
    excludedIds: allBoardItems(board)
      .filter((item) => item.selectedForPurchase)
      .map((item) => item.id),
  };
}

export function applySelectionLocally(
  board: Board,
  { includedIds, excludedIds }: { includedIds: string[]; excludedIds: string[] },
): void {
  const included = new Set(includedIds);
  const excluded = new Set(excludedIds);
  for (const item of allBoardItems(board)) {
    if (included.has(item.id)) item.selectedForPurchase = true;
    else if (excluded.has(item.id)) item.selectedForPurchase = false;
  }
}

/** Sends a selection change to the server — one batch mutation, same as the
 * web page's. A no-op when there's nothing to change. */
export async function pushSelection(selection: {
  includedIds: string[];
  excludedIds: string[];
}): Promise<void> {
  if (
    selection.includedIds.length === 0 &&
    selection.excludedIds.length === 0
  ) {
    return;
  }
  await widgetTrpc.fundExchange.purchaseList.applyFilterSelection.mutate(
    selection,
  );
}

export async function toggleItemSelectedForPurchase(
  itemId: string,
  selected: boolean,
): Promise<void> {
  await widgetTrpc.fundExchange.items.setSelectedForPurchase.mutate({
    id: itemId,
    selected,
  });
}

/**
 * Called from the app's own quick-add/edit screens right after a save, so
 * the widget reflects the change immediately instead of waiting for the
 * next `updatePeriodMillis` tick. `widgetNotFound` is a no-op here — if the
 * widget isn't on a home screen there's nothing to refresh.
 */
export async function refreshExchangeWidget(): Promise<void> {
  try {
    const board = await fetchBoard();
    const draw = async () => {
      const data = await buildExchangeWidgetData(board);
      await requestWidgetUpdate({
        widgetName: "ExchangeWidget",
        renderWidget: () => ExchangeWidget({ state: "data", ...data }),
        widgetNotFound: () => undefined,
      });
    };
    await draw();
    // A just-added item's picture isn't on the device yet — fetch it, then
    // redraw once so it replaces the placeholder tile.
    if (await syncThumbnails(board)) await draw();
  } catch {
    // Best-effort — the periodic update will eventually reconcile.
  }
}
