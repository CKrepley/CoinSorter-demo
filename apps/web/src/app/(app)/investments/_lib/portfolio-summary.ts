import type { RouterOutputs } from "@coinsorter/api";

export type Portfolio = NonNullable<RouterOutputs["investments"]["portfolio"]>;

export interface PortfolioSummaryFigures {
  totalValue: number;
  totalCash: number;
  /** Total paid for every currently-held position, across every account —
   * Schwab's blended average cost per symbol, summed; not a lot-by-lot
   * figure (see the note under `AccountPositionsTable`). */
  totalCostBasis: number;
  dayProfitLoss: number;
  /** Relative to yesterday's close: today's value minus today's move. */
  dayProfitLossPercent: number;
}

/** Used by the Investments page's `PortfolioSummary` card. */
export function summarizePortfolio(portfolio: Portfolio): PortfolioSummaryFigures {
  const totalValue = portfolio.accounts.reduce((sum, a) => sum + a.liquidationValue, 0);
  const totalCash = portfolio.accounts.reduce((sum, a) => sum + a.cashBalance, 0);
  const positionsValue = portfolio.accounts.reduce(
    (sum, a) => sum + a.positions.reduce((s, p) => s + p.marketValue, 0),
    0,
  );
  const totalCostBasis = portfolio.accounts.reduce(
    (sum, a) => sum + a.positions.reduce((s, p) => s + (p.marketValue - p.longOpenProfitLoss), 0),
    0,
  );
  const dayProfitLoss = portfolio.accounts.reduce(
    (sum, a) => sum + a.positions.reduce((s, p) => s + p.dayProfitLoss, 0),
    0,
  );
  // Percent relative to yesterday's *positions* value only — cash sitting in
  // the account doesn't move day to day, so folding it into the base (as
  // `totalValue` would) understates the percentage the more cash a portfolio
  // holds.
  const priorPositionsValue = positionsValue - dayProfitLoss;
  const dayProfitLossPercent =
    priorPositionsValue !== 0 ? (dayProfitLoss / priorPositionsValue) * 100 : 0;
  return { totalValue, totalCash, totalCostBasis, dayProfitLoss, dayProfitLossPercent };
}
