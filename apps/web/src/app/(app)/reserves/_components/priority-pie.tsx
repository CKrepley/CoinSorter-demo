// Same palette idea as `/budget`'s own `PALETTE` — kept as a local literal
// rather than a shared import, same precedent `category-split-grid.tsx`'s
// `card` token follows.
const PALETTE = [
  "#6366f1",
  "#22c55e",
  "#f59e0b",
  "#ec4899",
  "#06b6d4",
  "#a855f7",
  "#ef4444",
  "#84cc16",
  "#0ea5e9",
  "#f97316",
];

export function paletteColor(index: number): string {
  return PALETTE[index % PALETTE.length] ?? "var(--primary)";
}
