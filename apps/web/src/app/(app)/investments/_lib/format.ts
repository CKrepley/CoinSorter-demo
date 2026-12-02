/** Schwab reports plain dollars, not milliunits — unlike the YNAB-facing pages' `formatMilliunits`. */
export function formatUsd(n: number): string {
  return n.toLocaleString(undefined, { style: "currency", currency: "USD" });
}

/** Same as `formatUsd` but with an explicit +/- sign, for gain/loss figures. */
export function formatSignedUsd(n: number): string {
  const formatted = formatUsd(Math.abs(n));
  if (n > 0) return `+${formatted}`;
  if (n < 0) return `-${formatted}`;
  return formatted;
}

export function formatSignedPercent(n: number): string {
  const formatted = `${Math.abs(n).toFixed(2)}%`;
  if (n > 0) return `+${formatted}`;
  if (n < 0) return `-${formatted}`;
  return formatted;
}

// Schwab's account "type" field reflects margin-trading permission, not what
// the account is actually for — this user's CASH account is their IRA (IRAs
// can't margin trade) and their MARGIN account is the taxable Trading
// account. Falls back to the raw Schwab value for any other type.
const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  CASH: "IRA",
  MARGIN: "Trading",
};

export function accountTypeLabel(type: string): string {
  return ACCOUNT_TYPE_LABELS[type] ?? type;
}
