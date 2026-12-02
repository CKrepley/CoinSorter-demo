/**
 * Thin wrapper around Charles Schwab's Trader API (accounts/positions) and
 * Market Data API (quotes), plus the OAuth 2.0 dance both need an access
 * token from.
 *
 * `/accounts?fields=positions` (`RawAccountEnvelope`/`RawPosition`) has been
 * diffed against a live account — see `AssetType`'s `COLLECTIVE_INVESTMENT`
 * note. `currentDayProfitLoss`/`currentDayProfitLossPercentage` on that
 * endpoint were also confirmed live, but read implausible (see
 * `schwab-portfolio.ts`'s `refreshPortfolio`, which now recomputes day P/L
 * from `/quotes` instead of trusting those fields). `/quotes`
 * (`RawQuoteEnvelope`) is still unverified against a live response — written
 * from Schwab's published developer docs; diff it against real JSON before
 * trusting `netChange`/`netPercentChange` blindly.
 *
 * Unlike `@coinsorter/ynab-client`'s single long-lived personal access
 * token, Schwab uses three-legged OAuth 2.0:
 *   1. Send the user to `getAuthorizationUrl()` to approve access.
 *   2. Schwab redirects back to your `redirectUri` with `?code=...`.
 *   3. `exchangeAuthorizationCode()` trades that code for an access token
 *      (~30 min lifetime) and a refresh token (~7 day lifetime).
 *   4. `refreshAccessToken()` mints a new access token from the refresh
 *      token — do this proactively, not on 401, since Schwab also rotates
 *      the refresh token on every use and the caller must persist the new
 *      one or the next refresh will fail.
 * Step 1-2 require a real browser round-trip; steps 3-4 are pure HTTP and
 * live here. Token persistence/auto-refresh orchestration lives in
 * `@coinsorter/api` (see `services/schwab-tokens.ts`) — this package only
 * knows how to talk to Schwab, same "zero @coinsorter/db dependency"
 * separation as the YNAB client.
 */

const OAUTH_BASE_URL = "https://api.schwabapi.com/v1/oauth";
const TRADER_BASE_URL = "https://api.schwabapi.com/trader/v1";
const MARKET_DATA_BASE_URL = "https://api.schwabapi.com/marketdata/v1";

/** Refresh tokens are valid 7 days from issuance and are not extended by use. */
const REFRESH_TOKEN_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

export class SchwabApiError extends Error {
  readonly status: number;
  readonly endpoint: string;

  constructor(message: string, status: number, endpoint: string) {
    super(message);
    this.name = "SchwabApiError";
    this.status = status;
    this.endpoint = endpoint;
  }
}

/** Thrown by `refreshAccessToken` when the refresh token itself is expired/revoked — the caller must send the user through `getAuthorizationUrl()` again. */
export class SchwabReauthRequiredError extends Error {
  constructor() {
    super("Schwab refresh token is expired or revoked — user must reconnect via the OAuth authorize flow.");
    this.name = "SchwabReauthRequiredError";
  }
}

export interface SchwabTokens {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: Date;
  refreshTokenExpiresAt: Date;
}

export interface GetAuthorizationUrlOptions {
  clientId: string;
  redirectUri: string;
  /** Opaque value round-tripped by Schwab's redirect — use to prevent CSRF on the callback route. */
  state?: string;
}

/** Step 1: send the user here to approve access. */
export function getAuthorizationUrl(opts: GetAuthorizationUrlOptions): string {
  const params = new URLSearchParams({
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    response_type: "code",
  });
  if (opts.state) params.set("state", opts.state);
  return `${OAUTH_BASE_URL}/authorize?${params.toString()}`;
}

interface RawTokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  /** Seconds until the access token expires (Schwab currently issues ~1800s / 30 min). */
  expires_in: number;
  scope?: string;
  id_token?: string;
}

async function requestTokens(
  endpoint: string,
  clientId: string,
  clientSecret: string,
  body: URLSearchParams,
  refreshTokenIssuedAt: Date,
): Promise<SchwabTokens> {
  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");

  const res = await fetch(`${OAUTH_BASE_URL}/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basicAuth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!res.ok) {
    const responseBody = await res.text().catch(() => "");
    throw new SchwabApiError(`Schwab token request to ${endpoint} failed with ${res.status}: ${responseBody}`, res.status, endpoint);
  }

  const json = (await res.json()) as RawTokenResponse;
  const now = Date.now();
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    accessTokenExpiresAt: new Date(now + json.expires_in * 1000),
    // Schwab doesn't return a refresh-token expiry — it's a fixed 7 days from
    // issuance regardless of endpoint, so we compute it ourselves.
    refreshTokenExpiresAt: new Date(refreshTokenIssuedAt.getTime() + REFRESH_TOKEN_LIFETIME_MS),
  };
}

export interface ExchangeAuthorizationCodeOptions {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  /** The `code` query param Schwab appended to the redirect back to `redirectUri`. */
  code: string;
}

/** Step 3: trade the one-time authorization code for the first access + refresh token pair. */
export async function exchangeAuthorizationCode(opts: ExchangeAuthorizationCodeOptions): Promise<SchwabTokens> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: opts.code,
    redirect_uri: opts.redirectUri,
  });
  return requestTokens("/token (authorization_code)", opts.clientId, opts.clientSecret, body, new Date());
}

export interface RefreshAccessTokenOptions {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

/**
 * Step 4: mint a fresh access token. Schwab rotates the refresh token on
 * every use — the caller MUST persist the returned `refreshToken`, not just
 * `accessToken`, or the following refresh will fail with
 * `SchwabReauthRequiredError`.
 */
export async function refreshAccessToken(opts: RefreshAccessTokenOptions): Promise<SchwabTokens> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: opts.refreshToken,
  });
  try {
    return await requestTokens("/token (refresh_token)", opts.clientId, opts.clientSecret, body, new Date());
  } catch (err) {
    if (err instanceof SchwabApiError && (err.status === 400 || err.status === 401)) {
      throw new SchwabReauthRequiredError();
    }
    throw err;
  }
}

// Not exhaustive — Schwab's actual field is an open string enum. Kept as
// literals (not `| string`) for autocomplete; an unrecognized value from the
// wire still passes through fine since it's assigned via `as T`, same as
// every other cast in this file (no runtime validation of Schwab's JSON).
// `COLLECTIVE_INVESTMENT` confirmed against a live account — it's how Schwab
// classifies its own in-house ETFs (e.g. SCHA, SCHF), not a fund wrapper
// distinct from `ETF`.
export type AssetType =
  | "EQUITY"
  | "OPTION"
  | "MUTUAL_FUND"
  | "ETF"
  | "COLLECTIVE_INVESTMENT"
  | "FIXED_INCOME"
  | "CASH_EQUIVALENT"
  | "INDEX";

export interface SchwabPosition {
  symbol: string;
  description: string | null;
  assetType: AssetType;
  /** Long quantity minus short quantity — negative for a short position. */
  quantity: number;
  averagePrice: number;
  marketValue: number;
  dayProfitLoss: number;
  dayProfitLossPercent: number;
  /** Total unrealized gain/loss on the open position. */
  longOpenProfitLoss: number;
}

export interface SchwabAccount {
  /** Schwab's own account type label, e.g. "MARGIN", "CASH". */
  type: string;
  /** Last 4 digits only — the full account number never leaves this client (see file header re: hashValue). */
  accountNumberSuffix: string;
  liquidationValue: number;
  cashBalance: number;
  buyingPower: number;
  positions: SchwabPosition[];
}

interface RawInstrument {
  symbol: string;
  description?: string;
  assetType: AssetType;
}

interface RawPosition {
  instrument: RawInstrument;
  longQuantity: number;
  shortQuantity: number;
  averagePrice: number;
  marketValue: number;
  currentDayProfitLoss: number;
  currentDayProfitLossPercentage: number;
  longOpenProfitLoss?: number;
  shortOpenProfitLoss?: number;
}

interface RawSecuritiesAccount {
  type: string;
  accountNumber: string;
  currentBalances: {
    liquidationValue: number;
    cashBalance?: number;
    buyingPower?: number;
  };
  positions?: RawPosition[];
}

interface RawAccountEnvelope {
  securitiesAccount: RawSecuritiesAccount;
}

function mapPosition(raw: RawPosition): SchwabPosition {
  return {
    symbol: raw.instrument.symbol,
    description: raw.instrument.description ?? null,
    assetType: raw.instrument.assetType,
    quantity: raw.longQuantity - raw.shortQuantity,
    averagePrice: raw.averagePrice,
    marketValue: raw.marketValue,
    dayProfitLoss: raw.currentDayProfitLoss,
    dayProfitLossPercent: raw.currentDayProfitLossPercentage,
    longOpenProfitLoss: raw.longOpenProfitLoss ?? raw.shortOpenProfitLoss ?? 0,
  };
}

function mapAccount(raw: RawAccountEnvelope): SchwabAccount {
  const acct = raw.securitiesAccount;
  return {
    type: acct.type,
    accountNumberSuffix: acct.accountNumber.slice(-4),
    liquidationValue: acct.currentBalances.liquidationValue,
    cashBalance: acct.currentBalances.cashBalance ?? 0,
    buyingPower: acct.currentBalances.buyingPower ?? 0,
    positions: (acct.positions ?? []).map(mapPosition),
  };
}

export interface SchwabQuote {
  symbol: string;
  lastPrice: number;
  netChange: number;
  netPercentChange: number;
}

type RawQuoteEnvelope = Record<
  string,
  {
    quote?: {
      lastPrice: number;
      netChange: number;
      netPercentChange: number;
    };
  }
>;

/** Every call this client makes, for future call-volume logging (mirrors `YnabCallLogger`). */
export type SchwabCallLogger = (endpoint: string) => void | Promise<void>;

export interface CreateSchwabClientOptions {
  /** A currently-valid access token — this client does not refresh it. Callers get one from `services/schwab-tokens.ts`. */
  accessToken: string;
  onCall?: SchwabCallLogger;
}

export function createSchwabClient(opts: CreateSchwabClientOptions) {
  const { accessToken, onCall } = opts;

  async function request<T>(baseUrl: string, endpoint: string, init?: RequestInit): Promise<T> {
    await onCall?.(endpoint);

    const res = await fetch(`${baseUrl}${endpoint}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
        ...init?.headers,
      },
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new SchwabApiError(`Schwab API request to ${endpoint} failed with ${res.status}: ${body}`, res.status, endpoint);
    }

    return (await res.json()) as T;
  }

  return {
    /** GET /accounts?fields=positions — every linked account with its open positions. */
    async listAccounts(): Promise<SchwabAccount[]> {
      const json = await request<RawAccountEnvelope[]>(TRADER_BASE_URL, "/accounts?fields=positions");
      return json.map(mapAccount);
    },

    /** GET /quotes?symbols=... — real-time-ish quotes for a watchlist. Batches into one call. */
    async getQuotes(symbols: string[]): Promise<SchwabQuote[]> {
      if (symbols.length === 0) return [];
      const params = new URLSearchParams({ symbols: symbols.join(",") });
      const json = await request<RawQuoteEnvelope>(MARKET_DATA_BASE_URL, `/quotes?${params.toString()}`);
      return Object.entries(json)
        .filter((entry): entry is [string, { quote: NonNullable<RawQuoteEnvelope[string]["quote"]> }] => entry[1].quote != null)
        .map(([symbol, data]) => ({
          symbol,
          lastPrice: data.quote.lastPrice,
          netChange: data.quote.netChange,
          netPercentChange: data.quote.netPercentChange,
        }));
    },
  };
}

export type SchwabClient = ReturnType<typeof createSchwabClient>;
