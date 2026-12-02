import { eq } from "drizzle-orm";

import type {
  CachedAccount,
  CachedScheduledTransaction,
  CachedTransaction,
} from "@coinsorter/db/schema";
import { db } from "@coinsorter/db/client";
import { YnabApiCallLog, YnabTransactionCache } from "@coinsorter/db/schema";
import { createYnabClient } from "@coinsorter/ynab-client";

import { resolvePlanId } from "../lib/ynab-plan";

export interface TransactionCacheSnapshot {
  accounts: CachedAccount[];
  transactions: CachedTransaction[];
  scheduledTransactions: CachedScheduledTransaction[];
  fetchedAt: Date;
}

/**
 * Reads the cached transaction snapshot — never calls YNAB. This is the ONLY
 * way transaction data reaches the UI; the live YNAB call only happens inside
 * `refreshTransactionsCache`, either an explicit "Refresh" click or
 * `refreshYnabCacheIfDue`'s hourly opportunistic trigger. Same rate-limit
 * rationale as `getCachedCategories`.
 */
export async function getCachedTransactions(): Promise<TransactionCacheSnapshot | null> {
  const row = await db.query.YnabTransactionCache.findFirst();
  if (!row) return null;
  return {
    accounts: row.accounts,
    transactions: row.transactions,
    scheduledTransactions: row.scheduledTransactions,
    fetchedAt: row.fetchedAt,
  };
}

/**
 * Calls YNAB (3 requests: accounts + the plan's full transaction history +
 * every scheduled-transaction template) and overwrites the singleton cache
 * row. The only code path that fetches transaction data live — called either
 * in direct response to a user clicking "Refresh" (`triggeredBy: "manual"`,
 * the default) or by `refreshYnabCacheIfDue`'s (ynab-auto-refresh.ts) hourly
 * opportunistic check (`"opportunistic"`).
 */
export async function refreshTransactionsCache(
  triggeredBy: "manual" | "opportunistic" = "manual",
): Promise<TransactionCacheSnapshot> {
  const ynabPat = process.env.YNAB_PAT;
  if (!ynabPat) throw new Error("Missing YNAB_PAT environment variable");

  const ynab = createYnabClient({
    personalAccessToken: ynabPat,
    onCall: async (endpoint) => {
      await db.insert(YnabApiCallLog).values({ endpoint, triggeredBy });
    },
  });

  const planId = await resolvePlanId(ynab);
  const [accounts, transactions, scheduledTransactions] = await Promise.all([
    ynab.listAccounts(planId),
    ynab.listAllTransactions(planId),
    ynab.listScheduledTransactions(planId),
  ]);

  const fetchedAt = new Date();
  const existing = await db.query.YnabTransactionCache.findFirst();
  if (existing) {
    await db
      .update(YnabTransactionCache)
      .set({ accounts, transactions, scheduledTransactions, fetchedAt })
      .where(eq(YnabTransactionCache.id, existing.id));
  } else {
    await db
      .insert(YnabTransactionCache)
      .values({ accounts, transactions, scheduledTransactions, fetchedAt });
  }

  return { accounts, transactions, scheduledTransactions, fetchedAt };
}
