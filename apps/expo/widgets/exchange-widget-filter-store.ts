import * as FileSystem from "expo-file-system/legacy";

/**
 * Which of the Exchange board's three purchasing-power filters (mirrors the
 * web page's red/green/blue "$"/"#"/"★" capsules) is currently highlighted in
 * the widget. Persisted to a small file since the widget's headless task
 * handler gets a fresh JS call per render — there's no live component state
 * to hold it across taps.
 */
export type FilterKey = "mostExpensive" | "maxItems" | "priority";

const FILE_URI = `${FileSystem.documentDirectory}exchange-widget-filter.json`;

export async function getSelectedFilter(): Promise<FilterKey | null> {
  try {
    const info = await FileSystem.getInfoAsync(FILE_URI);
    if (!info.exists) return null;
    const raw = await FileSystem.readAsStringAsync(FILE_URI);
    const parsed = JSON.parse(raw) as { key: FilterKey | null };
    return parsed.key;
  } catch {
    return null;
  }
}

export async function setSelectedFilter(key: FilterKey | null): Promise<void> {
  await FileSystem.writeAsStringAsync(FILE_URI, JSON.stringify({ key }));
}

/**
 * How the widget lists the wishlist: "groups" (group → category → items, the
 * original layout) or "priority" (one combined list of every item, sorted by
 * the board-wide `priorityRank` — same idea as the web Exchange page's
 * "Priority Mode"). Persisted the same way as the filter, for the same
 * reason. Defaults to "groups".
 */
export type ViewMode = "groups" | "priority";

const VIEW_FILE_URI = `${FileSystem.documentDirectory}exchange-widget-view.json`;

export async function getViewMode(): Promise<ViewMode> {
  try {
    const info = await FileSystem.getInfoAsync(VIEW_FILE_URI);
    if (!info.exists) return "groups";
    const raw = await FileSystem.readAsStringAsync(VIEW_FILE_URI);
    const parsed = JSON.parse(raw) as { mode?: ViewMode };
    return parsed.mode === "priority" ? "priority" : "groups";
  } catch {
    return "groups";
  }
}

export async function setViewMode(mode: ViewMode): Promise<void> {
  await FileSystem.writeAsStringAsync(VIEW_FILE_URI, JSON.stringify({ mode }));
}

/**
 * Which item, if any, the widget is currently showing the detail view for
 * (tapping an item row opens it in place — the app is not launched). Null =
 * the normal list view. Persisted the same way as the other widget state.
 */
const DETAIL_FILE_URI = `${FileSystem.documentDirectory}exchange-widget-detail.json`;

export async function getViewingItemId(): Promise<string | null> {
  try {
    const info = await FileSystem.getInfoAsync(DETAIL_FILE_URI);
    if (!info.exists) return null;
    const raw = await FileSystem.readAsStringAsync(DETAIL_FILE_URI);
    const parsed = JSON.parse(raw) as { id?: string | null };
    return typeof parsed.id === "string" ? parsed.id : null;
  } catch {
    return null;
  }
}

export async function setViewingItemId(id: string | null): Promise<void> {
  await FileSystem.writeAsStringAsync(DETAIL_FILE_URI, JSON.stringify({ id }));
}

/**
 * Widget setting: draw the widget's own background (the dark rounded panel
 * behind everything) or leave it transparent so the wallpaper shows through.
 * The cards/rows/buttons inside keep their fills either way. Persisted the
 * same way as the filter and view mode. Defaults to opaque (false).
 */
const BACKGROUND_FILE_URI = `${FileSystem.documentDirectory}exchange-widget-background.json`;

export async function getTransparentBackground(): Promise<boolean> {
  try {
    const info = await FileSystem.getInfoAsync(BACKGROUND_FILE_URI);
    if (!info.exists) return false;
    const raw = await FileSystem.readAsStringAsync(BACKGROUND_FILE_URI);
    const parsed = JSON.parse(raw) as { transparent?: boolean };
    return parsed.transparent === true;
  } catch {
    return false;
  }
}

export async function setTransparentBackground(
  transparent: boolean,
): Promise<void> {
  await FileSystem.writeAsStringAsync(
    BACKGROUND_FILE_URI,
    JSON.stringify({ transparent }),
  );
}
