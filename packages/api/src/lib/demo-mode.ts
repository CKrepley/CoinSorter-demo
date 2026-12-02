/**
 * Demo build switch. When `DEMO_MODE=1` the app runs against fake data only:
 * no real YNAB/Schwab/FRED calls, no OAuth, no external triggers. Reads env
 * directly (same convention as `process.env.YNAB_PAT` in this package).
 */
export function isDemoMode(): boolean {
  return process.env.DEMO_MODE === "1";
}

// Many services read `process.env.YNAB_PAT` directly and throw if unset; the
// fake YNAB client never uses the value, so give them a placeholder.
if (isDemoMode()) {
  process.env.YNAB_PAT ??= "demo-placeholder";
}
