// Same tokens as the Fund Exchange/Investments features' `_lib/styles.ts` —
// kept as a per-feature copy rather than a shared import, matching that
// file's own precedent.
export const card = "rounded-xl border bg-card shadow-sm";
export const label = "text-sm font-medium text-foreground whitespace-nowrap";
// Full width of whatever column/grid cell it sits in — a fixed w-28 used to
// clip larger dollar figures (e.g. a $240,000 home price). NumberField's
// wrapper is a block element sized by its section's grid, so this stretches
// to fill that consistently instead of shrink-wrapping to its own content.
export const input =
  "border-input bg-background w-full rounded-md border px-3 py-2 text-sm outline-none transition focus:ring-1 focus:ring-ring [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";
