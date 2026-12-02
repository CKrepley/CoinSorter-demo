import { pgTable } from "drizzle-orm/pg-core";

/**
 * Singleton row holding the current Schwab OAuth token pair (see
 * `@coinsorter/schwab-client` for the token dance). Single-user app, so one
 * row is enough — same pattern as `CheckSettings`. `refreshTokenExpiresAt`
 * lets `services/schwab-tokens.ts` tell "access token needs a refresh" apart
 * from "refresh token is dead too, user must reconnect."
 */
export const SchwabTokens = pgTable("schwab_tokens", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  accessToken: t.text().notNull(),
  refreshToken: t.text().notNull(),
  accessTokenExpiresAt: t.timestamp({ mode: "date", withTimezone: true }).notNull(),
  refreshTokenExpiresAt: t.timestamp({ mode: "date", withTimezone: true }).notNull(),
  updatedAt: t.timestamp({ mode: "date", withTimezone: true }).$onUpdateFn(() => new Date()),
}));

/**
 * Shapes mirror `@coinsorter/schwab-client`'s `SchwabAccount`/`SchwabPosition`
 * but are redeclared here (not imported) so `@coinsorter/db` stays free of a
 * dependency on the Schwab client package — same rationale as
 * `CachedCategoryGroup` in `ynab-cache.ts`. Only the account number's last 4
 * digits are ever persisted, never the full number.
 */
export interface CachedSchwabPosition {
  symbol: string;
  description: string | null;
  assetType: string;
  quantity: number;
  averagePrice: number;
  marketValue: number;
  dayProfitLoss: number;
  dayProfitLossPercent: number;
  longOpenProfitLoss: number;
}

export interface CachedSchwabAccount {
  type: string;
  accountNumberSuffix: string;
  liquidationValue: number;
  cashBalance: number;
  buyingPower: number;
  positions: CachedSchwabPosition[];
}

/**
 * Singleton cache of every linked Schwab account + its positions, refreshed
 * only on explicit user action (never on page load) — same "don't poll on
 * mount" convention as `YnabCategoryCache`, see `services/schwab-portfolio.ts`.
 */
export const SchwabPortfolioCache = pgTable("schwab_portfolio_cache", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  accounts: t.jsonb().$type<CachedSchwabAccount[]>().notNull(),
  fetchedAt: t.timestamp().notNull(),
}));
