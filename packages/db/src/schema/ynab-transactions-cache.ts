import { pgTable } from "drizzle-orm/pg-core";

/**
 * Shapes mirror `@coinsorter/ynab-client`'s `Account`/`YnabTransaction` but
 * are redeclared here (not imported) so `@coinsorter/db` stays free of a
 * dependency on the YNAB client package — same rationale as
 * `CachedCategoryGroup` in `ynab-cache.ts`.
 */
export interface CachedAccount {
  id: string;
  name: string;
  type: string;
  closed: boolean;
  balance: number;
}

/** One line of a split transaction — see `YnabSubtransaction` in
 * `@coinsorter/ynab-client`. */
export interface CachedSubtransaction {
  id: string;
  amount: number;
  payeeId: string | null;
  payeeName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  memo: string | null;
}

export interface CachedTransaction {
  id: string;
  date: string;
  amount: number;
  accountId: string;
  accountName: string;
  payeeId: string | null;
  payeeName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  memo: string | null;
  cleared: "cleared" | "uncleared" | "reconciled";
  /** Non-empty only when `categoryName` is YNAB's "Split" placeholder. Absent
   * (not just empty) on rows cached before this field existed. */
  subtransactions?: CachedSubtransaction[];
}

/** A recurring transaction template — mirrors
 * `YnabScheduledTransaction` in `@coinsorter/ynab-client`. Hasn't happened
 * yet, so unlike `CachedTransaction` it carries no `cleared` status, only
 * its next scheduled occurrence date. */
export interface CachedScheduledTransaction {
  id: string;
  dateNext: string;
  amount: number;
  accountId: string;
  accountName: string;
  payeeId: string | null;
  payeeName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  memo: string | null;
}

/**
 * Singleton cache of every YNAB account + its full transaction history +
 * every recurring scheduled-transaction template, refreshed only on
 * explicit user action (never on page load) — same "don't poll on mount"
 * convention as `YnabCategoryCache`, see `services/ynab-transactions-cache.ts`.
 */
export const YnabTransactionCache = pgTable("ynab_transaction_cache", (t) => ({
  id: t.uuid().notNull().primaryKey().defaultRandom(),
  accounts: t.jsonb().$type<CachedAccount[]>().notNull(),
  transactions: t.jsonb().$type<CachedTransaction[]>().notNull(),
  scheduledTransactions: t.jsonb().$type<CachedScheduledTransaction[]>().notNull().default([]),
  fetchedAt: t.timestamp().notNull(),
}));
