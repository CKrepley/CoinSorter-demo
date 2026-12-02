// Mirrors @coinsorter/schwab-client's `AssetType` union — kept as a plain
// string map here since apps/web doesn't depend on that package directly.
// Order here is also display order — brokerage-conventional (equities first,
// cash-like instruments last).
const CATEGORY_LABELS: Record<string, string> = {
  EQUITY: "Stocks",
  ETF: "ETFs",
  // Confirmed live: Schwab classifies its own in-house ETFs (SCHA, SCHF, …)
  // as COLLECTIVE_INVESTMENT rather than ETF — same bucket either way.
  COLLECTIVE_INVESTMENT: "ETFs",
  MUTUAL_FUND: "Mutual Funds",
  FIXED_INCOME: "Fixed Income",
  OPTION: "Options",
  CASH_EQUIVALENT: "Cash Equivalents",
  INDEX: "Indices",
};

const OTHER_CATEGORY = "Other";
const CATEGORY_ORDER = [...Object.values(CATEGORY_LABELS), OTHER_CATEGORY];

export function assetCategoryLabel(assetType: string): string {
  return CATEGORY_LABELS[assetType] ?? OTHER_CATEGORY;
}

export function categorySortIndex(label: string): number {
  const index = CATEGORY_ORDER.indexOf(label);
  return index === -1 ? CATEGORY_ORDER.length : index;
}
