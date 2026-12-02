// Ported from WishingWell_v2's lib/colors.ts. There it was kept in sync with
// the Android app's Kotlin color palette; that constraint doesn't apply
// here, so this is just a fixed palette.
export const GROUP_COLORS = [
  "#2A2438", // violet
  "#1F3A2E", // green
  "#2E2A1A", // amber
  "#1A2A38", // blue
  "#3A1A2A", // rose
  "#243A3A", // teal
] as const;

export function groupColor(index: number | null | undefined, fallbackIndex = 0): string {
  const i = index ?? fallbackIndex;
  return GROUP_COLORS.at(((i % GROUP_COLORS.length) + GROUP_COLORS.length) % GROUP_COLORS.length) ?? GROUP_COLORS[0];
}

export const PP_COLORS = {
  mostExpensive: "#D32F2F",
  maxItems: "#388E3C",
  priority: "#1976D2",
} as const;
