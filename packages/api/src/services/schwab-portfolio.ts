import { eq } from "drizzle-orm";

import { db } from "@coinsorter/db/client";
import type { CachedSchwabAccount } from "@coinsorter/db/schema";
import { SchwabPortfolioCache } from "@coinsorter/db/schema";
import type { SchwabClient } from "@coinsorter/schwab-client";
import { createSchwabClient } from "@coinsorter/schwab-client";

import { isDemoMode } from "../lib/demo-mode";
import { getDemoPortfolio } from "./demo-schwab";
import { getValidAccessToken } from "./schwab-tokens";

/**
 * `/accounts`' own `currentDayProfitLoss`/`currentDayProfitLossPercentage`
 * per position were confirmed live to be wildly implausible (e.g. a
 * diversified ETF reporting a -50% single-day move) — a known Schwab Trader
 * API data-quality issue, not a mapping bug on our end. `/quotes`'
 * `netChange`/`netPercentChange` (last price vs. previous close) is the
 * standard, reliable source for a day change, so every position's day P/L
 * is recomputed from quotes here instead of trusted from the accounts
 * response. Falls back to the accounts-reported figures for any symbol
 * quotes doesn't return (e.g. `/quotes` failing outright, or missing that
 * one symbol) rather than failing the whole refresh.
 */
async function withQuoteBasedDayProfitLoss(
  schwab: SchwabClient,
  accounts: CachedSchwabAccount[],
): Promise<CachedSchwabAccount[]> {
  const symbols = [...new Set(accounts.flatMap((a) => a.positions.map((p) => p.symbol)))];
  if (symbols.length === 0) return accounts;

  let quoteBySymbol: Map<string, { netChange: number; netPercentChange: number }>;
  try {
    const quotes = await schwab.getQuotes(symbols);
    quoteBySymbol = new Map(quotes.map((q) => [q.symbol, q]));
  } catch {
    return accounts;
  }

  return accounts.map((account) => ({
    ...account,
    positions: account.positions.map((position) => {
      const quote = quoteBySymbol.get(position.symbol);
      if (!quote) return position;
      return {
        ...position,
        dayProfitLoss: quote.netChange * position.quantity,
        dayProfitLossPercent: quote.netPercentChange,
      };
    }),
  }));
}

export interface PortfolioSnapshot {
  accounts: CachedSchwabAccount[];
  fetchedAt: Date;
}

/**
 * Reads the cached portfolio snapshot — never calls Schwab. This is the only
 * way account/position data reaches the UI on page load; the live Schwab
 * call only happens inside `refreshPortfolio`, triggered by an explicit user
 * action. Same "don't poll on mount" rule as `getCachedCategories`.
 */
export async function getCachedPortfolio(): Promise<PortfolioSnapshot | null> {
  if (isDemoMode()) return getDemoPortfolio();
  const row = await db.query.SchwabPortfolioCache.findFirst();
  if (!row) return null;
  return { accounts: row.accounts, fetchedAt: row.fetchedAt };
}

/**
 * Calls Schwab (2 requests: accounts, then quotes) and overwrites the
 * singleton cache row. The only code path that fetches portfolio data live —
 * call it only in direct response to a user clicking "Refresh".
 */
export async function refreshPortfolio(): Promise<PortfolioSnapshot> {
  if (isDemoMode()) return getDemoPortfolio();
  const accessToken = await getValidAccessToken();
  if (!accessToken) {
    throw new Error("Schwab is not connected yet — complete the OAuth authorize flow first.");
  }

  const schwab = createSchwabClient({ accessToken });
  const rawAccounts: CachedSchwabAccount[] = await schwab.listAccounts();
  const accounts = await withQuoteBasedDayProfitLoss(schwab, rawAccounts);

  const fetchedAt = new Date();
  const existing = await db.query.SchwabPortfolioCache.findFirst();
  if (existing) {
    await db.update(SchwabPortfolioCache).set({ accounts, fetchedAt }).where(eq(SchwabPortfolioCache.id, existing.id));
  } else {
    await db.insert(SchwabPortfolioCache).values({ accounts, fetchedAt });
  }

  return { accounts, fetchedAt };
}
