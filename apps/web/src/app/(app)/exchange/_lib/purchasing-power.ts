/**
 * A tiny client-side display helper — the real fund math lives server-side in
 * packages/api/src/services/fund-exchange-math.ts and is precomputed into the
 * board payload. This one function is duplicated here (matching WishingWell's
 * own dashboard-board.tsx, which kept its own copy separate from
 * lib/purchasingPower.ts) purely to render a limit's resolved dollar amount
 * next to its raw fixed/percent input in the shared-funds admin table.
 */
export function resolveLimitAmount(limit: { type: "fixed" | "percent"; value: number }, fundAmount: number): number {
  const raw = limit.type === "fixed" ? limit.value : (fundAmount * limit.value) / 100;
  return Math.max(0, Math.min(raw, fundAmount));
}
