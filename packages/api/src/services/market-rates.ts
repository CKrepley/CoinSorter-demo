/**
 * Public market rates from FRED (St. Louis Fed). Uses FRED's keyless
 * `fredgraph.csv` download — no account or API key — so nothing to configure.
 * Both series update at most daily (prime) / weekly (Freddie Mac PMMS), so a
 * long in-memory TTL is plenty and keeps this off the hot path; on a fetch
 * failure the last good value is served instead of an error.
 */

import { isDemoMode } from "../lib/demo-mode";

/** Freddie Mac PMMS 30-year fixed average, weekly. */
const MORTGAGE_30Y_SERIES = "MORTGAGE30US";
/** Bank Prime Loan Rate (the WSJ prime), daily. */
const PRIME_SERIES = "DPRIME";

/**
 * Typical HELOC margin over prime. A lender's real margin varies with CLTV
 * and credit (roughly 0 to +2), so this is an estimate, not a quote.
 */
export const HELOC_MARGIN_PERCENT = 0.5;

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;

export interface RatePoint {
  /** Percent, e.g. 7.28 */
  rate: number;
  /** ISO date (YYYY-MM-DD) FRED published the observation for */
  date: string;
}

export interface MarketRates {
  mortgage30: RatePoint | null;
  prime: RatePoint | null;
  helocMarginPercent: number;
}

/** Last row of a FRED CSV with a numeric value ("." marks a missing day). */
function parseLatest(csv: string): RatePoint | null {
  const lines = csv.trim().split(/\r?\n/);
  for (let i = lines.length - 1; i > 0; i--) {
    const [date, raw] = (lines[i] ?? "").split(",");
    const rate = Number(raw);
    if (date && raw && raw !== "." && Number.isFinite(rate)) {
      return { rate, date };
    }
  }
  return null;
}

async function fetchLatest(seriesId: string): Promise<RatePoint | null> {
  // `cosd` limits the download to recent rows instead of the full history.
  const since = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const res = await fetch(
    `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${seriesId}&cosd=${since}`,
    { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
  );
  if (!res.ok) throw new Error(`FRED ${seriesId} responded ${res.status}`);
  return parseLatest(await res.text());
}

let cache: { rates: MarketRates; fetchedAt: number } | null = null;

export async function getMarketRates(): Promise<MarketRates> {
  if (isDemoMode()) {
    // Invented fixed values — no FRED call in demo mode.
    const date = new Date().toISOString().slice(0, 10);
    return {
      mortgage30: { rate: 6.42, date },
      prime: { rate: 7.25, date },
      helocMarginPercent: HELOC_MARGIN_PERCENT,
    };
  }
  if (cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS) return cache.rates;

  const [mortgage30, prime] = await Promise.allSettled([
    fetchLatest(MORTGAGE_30Y_SERIES),
    fetchLatest(PRIME_SERIES),
  ]);

  const rates: MarketRates = {
    // Per-series fallback to the last good value so one failing series
    // doesn't blank the other.
    mortgage30:
      mortgage30.status === "fulfilled"
        ? mortgage30.value
        : (cache?.rates.mortgage30 ?? null),
    prime:
      prime.status === "fulfilled" ? prime.value : (cache?.rates.prime ?? null),
    helocMarginPercent: HELOC_MARGIN_PERCENT,
  };

  // Only start the TTL clock on a fully successful fetch, so a transient
  // failure is retried on the next request rather than pinned for 6 hours.
  if (mortgage30.status === "fulfilled" && prime.status === "fulfilled") {
    cache = { rates, fetchedAt: Date.now() };
  }
  return rates;
}
