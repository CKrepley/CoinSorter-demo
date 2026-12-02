import type { CachedSchwabAccount } from "@coinsorter/db/schema";

import type { PortfolioSnapshot } from "./schwab-portfolio";

/** Fully invented portfolio served in demo mode (DEMO_MODE=1). No Schwab, no DB. */
function pos(
  symbol: string,
  description: string,
  assetType: string,
  quantity: number,
  averagePrice: number,
  price: number,
  dayPct: number,
) {
  const marketValue = Math.round(quantity * price * 100) / 100;
  return {
    symbol,
    description,
    assetType,
    quantity,
    averagePrice,
    marketValue,
    dayProfitLoss: Math.round(marketValue * (dayPct / 100) * 100) / 100,
    dayProfitLossPercent: dayPct,
    longOpenProfitLoss: Math.round((price - averagePrice) * quantity * 100) / 100,
  };
}

const DEMO_ACCOUNTS: CachedSchwabAccount[] = (() => {
  const brokerage = [
    pos("VTI", "VANGUARD TOTAL STOCK MARKET ETF", "COLLECTIVE_INVESTMENT", 120, 218.4, 271.85, 0.42),
    pos("VXUS", "VANGUARD TOTAL INTL STOCK ETF", "COLLECTIVE_INVESTMENT", 150, 56.1, 64.2, -0.18),
    pos("BND", "VANGUARD TOTAL BOND MARKET ETF", "COLLECTIVE_INVESTMENT", 80, 73.9, 72.35, 0.05),
  ];
  const roth = [
    pos("VTI", "VANGUARD TOTAL STOCK MARKET ETF", "COLLECTIVE_INVESTMENT", 45, 241.0, 271.85, 0.42),
    pos("VXUS", "VANGUARD TOTAL INTL STOCK ETF", "COLLECTIVE_INVESTMENT", 60, 58.7, 64.2, -0.18),
  ];
  const trad = [
    pos("VTI", "VANGUARD TOTAL STOCK MARKET ETF", "COLLECTIVE_INVESTMENT", 70, 205.5, 271.85, 0.42),
    pos("BND", "VANGUARD TOTAL BOND MARKET ETF", "COLLECTIVE_INVESTMENT", 140, 74.8, 72.35, 0.05),
    pos("SCHD", "SCHWAB US DIVIDEND EQUITY ETF", "COLLECTIVE_INVESTMENT", 90, 26.4, 29.1, 0.21),
  ];
  const account = (
    type: string,
    accountNumberSuffix: string,
    positions: ReturnType<typeof pos>[],
    cashBalance: number,
    buyingPower: number,
  ): CachedSchwabAccount => ({
    type,
    accountNumberSuffix,
    liquidationValue:
      Math.round((positions.reduce((s, p) => s + p.marketValue, 0) + cashBalance) * 100) / 100,
    cashBalance,
    buyingPower,
    positions,
  });
  return [
    account("MARGIN", "4821", brokerage, 3250.18, 3250.18),
    account("CASH", "7305", roth, 612.4, 612.4),
    account("CASH", "1196", trad, 1480.75, 1480.75),
  ];
})();

/** Static snapshot, "fetched" at the time of the call so it always looks fresh. */
export function getDemoPortfolio(): PortfolioSnapshot {
  return { accounts: DEMO_ACCOUNTS, fetchedAt: new Date() };
}
