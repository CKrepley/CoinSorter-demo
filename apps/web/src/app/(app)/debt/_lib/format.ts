// Same helpers as `mortgage/_lib/format.ts` — kept as a per-feature copy
// rather than a shared import, matching that file's own precedent.

/** Whole-dollar, no cents — reserved for the payoff chart's Y-axis tick
 * labels, where cents would just be clutter. Every actual money *value*
 * shown on the page (a stat, a row, an input) uses `formatUsdPrecise`
 * instead, so it always shows two decimal places. */
export function formatUsd(n: number): string {
  return n.toLocaleString(undefined, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
}

/** Plain dollars, always two decimal places — this page's inputs/outputs
 * are user-typed dollar amounts, not YNAB milliunits. */
export function formatUsdPrecise(n: number): string {
  return n.toLocaleString(undefined, { style: "currency", currency: "USD" });
}
