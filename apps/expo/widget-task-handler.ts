import type { WidgetTaskHandlerProps } from "react-native-android-widget";

import { ExchangeWidget } from "./widgets/ExchangeWidget";
import type { FilterKey } from "./widgets/exchange-widget-filter-store";
import {
  getTransparentBackground,
  setSelectedFilter,
  setTransparentBackground,
  setViewingItemId,
  setViewMode,
} from "./widgets/exchange-widget-filter-store";
import {
  applySelectionLocally,
  buildExchangeWidgetData,
  fetchBoard,
  loadCachedBoard,
  pushSelection,
  saveCachedBoard,
  selectionForClear,
  selectionForFilter,
  setItemSelectedLocally,
  syncThumbnails,
  toggleItemSelectedForPurchase,
} from "./widgets/render-exchange-widget";

type Board = NonNullable<Awaited<ReturnType<typeof loadCachedBoard>>>;

/** Redraws the widget from a board — purely local (persisted settings +
 * on-device thumbnails), no network. */
async function draw(props: WidgetTaskHandlerProps, board: Board) {
  const data = await buildExchangeWidgetData(board);
  const element = ExchangeWidget({ state: "data", ...data });
  props.renderWidget(element);
}

/** Redraws from the latest cached board — used after a background step (a
 * thumbnail landing) so a tap that happened in the meantime isn't undone by
 * a stale in-memory copy. */
async function redrawFromCache(props: WidgetTaskHandlerProps) {
  const board = await loadCachedBoard();
  if (board) await draw(props, board);
}

/** Fetches any item pictures the device doesn't have yet, and redraws once if
 * some arrived. Runs after the widget is already on screen, so a slow image
 * never delays a tap's visible result. */
async function fillThumbnails(props: WidgetTaskHandlerProps, board: Board) {
  try {
    if (await syncThumbnails(board)) await redrawFromCache(props);
  } catch (err) {
    console.error("[ExchangeWidget] thumbnail sync failed:", err);
  }
}

/**
 * Fetches the live board and redraws with it — the periodic/added/resized
 * path, and the recovery path when a tap's server call fails. If the fetch
 * fails and something is already on screen, that stays (the next tick will
 * retry) rather than being replaced by an error tile.
 */
async function refreshFromNetwork(
  props: WidgetTaskHandlerProps,
  { hasOnScreen }: { hasOnScreen: boolean },
): Promise<void> {
  try {
    const board = await fetchBoard();
    await draw(props, board);
    await fillThumbnails(props, board);
  } catch (err) {
    console.error("[ExchangeWidget] fetch failed:", err);
    if (hasOnScreen) return;
    props.renderWidget(
      ExchangeWidget({
        state: "error",
        transparentBackground: await getTransparentBackground(),
      }),
    );
  }
}

/** The board to apply a tap to: the cached one, or — only the very first
 * time, before anything has been cached — a fetch. */
async function boardForTap(): Promise<Board> {
  return (await loadCachedBoard()) ?? (await fetchBoard());
}

/**
 * Live handler for `ExchangeWidget` (fetches real Exchange board data).
 * Requires an Expo Dev Client / EAS build, NOT Expo Go (native code).
 * `PaycheckWidget` is unregistered for now — see app.config.ts.
 *
 * Taps are local-first: the result is applied to the cached board and drawn
 * straight away, and only then does the server get told. Selection changes
 * never alter anything else the widget shows, so nothing needs refetching
 * after a successful server call — a failed one falls back to a full refresh,
 * which also undoes the optimistic change.
 */
export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  if (props.widgetInfo.widgetName !== "ExchangeWidget") return;

  switch (props.widgetAction) {
    case "WIDGET_ADDED":
    case "WIDGET_UPDATE":
    case "WIDGET_RESIZED": {
      // Show what we last knew right away; only fall back to the loading tile
      // on a first run with nothing cached.
      const cached = await loadCachedBoard();
      if (cached) {
        await draw(props, cached);
      } else {
        props.renderWidget(
          ExchangeWidget({
            state: "loading",
            transparentBackground: await getTransparentBackground(),
          }),
        );
      }
      await refreshFromNetwork(props, { hasOnScreen: cached != null });
      break;
    }
    case "WIDGET_CLICK": {
      const data = props.clickActionData as
        | {
            id?: unknown;
            selected?: unknown;
            key?: unknown;
            mode?: unknown;
            transparent?: unknown;
          }
        | undefined;
      try {
        if (props.clickAction === "TOGGLE_ITEM") {
          const itemId = typeof data?.id === "string" ? data.id : undefined;
          if (!itemId) break;
          const selected = !data?.selected;
          const board = await boardForTap();
          setItemSelectedLocally(board, itemId, selected);
          // Draw first, persist after — the disk write shouldn't sit in front
          // of the visible change.
          await draw(props, board);
          await saveCachedBoard(board);
          await pushOrRecover(props, () =>
            toggleItemSelectedForPurchase(itemId, selected),
          );
        } else if (props.clickAction === "SET_FILTER") {
          const key: FilterKey | null =
            data?.key === "mostExpensive" ||
            data?.key === "maxItems" ||
            data?.key === "priority"
              ? data.key
              : null;
          await setSelectedFilter(key);
          // Turning a filter on applies its selection (matching items get
          // selected, the rest deselected) and hides the non-matching items;
          // turning it off (key null) deselects everything and shows all
          // items again.
          const board = await boardForTap();
          const selection = key
            ? selectionForFilter(board, key)
            : selectionForClear(board);
          applySelectionLocally(board, selection);
          await draw(props, board);
          await saveCachedBoard(board);
          await pushOrRecover(props, () => pushSelection(selection));
        } else if (props.clickAction === "CLEAR_SELECTED") {
          // The footer's "Clear": deselect everything and drop any filter,
          // same as the web page's "Clear Selected" (which also resets its
          // filters — otherwise a filter would keep hiding items for a
          // selection that no longer exists).
          await setSelectedFilter(null);
          const board = await boardForTap();
          const selection = selectionForClear(board);
          applySelectionLocally(board, selection);
          await draw(props, board);
          await saveCachedBoard(board);
          await pushOrRecover(props, () => pushSelection(selection));
        } else if (
          props.clickAction === "VIEW_ITEM" ||
          props.clickAction === "CLOSE_DETAIL" ||
          props.clickAction === "SET_VIEW" ||
          props.clickAction === "TOGGLE_BG"
        ) {
          // Pure display state — the new look is fully determined by the
          // cached board plus a small local setting, so there's no network
          // involved at all.
          if (props.clickAction === "VIEW_ITEM") {
            await setViewingItemId(typeof data?.id === "string" ? data.id : null);
          } else if (props.clickAction === "CLOSE_DETAIL") {
            await setViewingItemId(null);
          } else if (props.clickAction === "SET_VIEW") {
            await setViewMode(data?.mode === "priority" ? "priority" : "groups");
          } else {
            await setTransparentBackground(data?.transparent === true);
          }
          const board = await boardForTap();
          await draw(props, board);
        }
      } catch (err) {
        console.error("[ExchangeWidget] tap failed:", err);
        await refreshFromNetwork(props, {
          hasOnScreen: (await loadCachedBoard()) != null,
        });
      }
      break;
    }
    case "WIDGET_DELETED":
    default:
      break;
  }
}

/** Runs a tap's server write after the optimistic redraw. If it fails, pull
 * the real board and redraw so the widget doesn't keep showing a change the
 * server never accepted. */
async function pushOrRecover(
  props: WidgetTaskHandlerProps,
  push: () => Promise<void>,
): Promise<void> {
  try {
    await push();
  } catch (err) {
    console.error("[ExchangeWidget] saving selection failed:", err);
    await refreshFromNetwork(props, { hasOnScreen: true });
  }
}
