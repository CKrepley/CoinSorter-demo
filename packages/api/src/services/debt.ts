import { desc, eq } from "drizzle-orm";

import { db } from "@coinsorter/db/client";
import { Debt as DebtTable } from "@coinsorter/db/schema";

import { ensureMortgageSettings } from "./mortgage-settings";
import { getCachedTransactions } from "./ynab-transactions-cache";

type DebtRow = typeof DebtTable.$inferSelect;

export type BalanceSource = "manual" | "live" | "manual-fallback";

export interface DebtWithLiveBalance extends DebtRow {
  effectiveBalance: number;
  balanceSource: BalanceSource;
}

/**
 * A `Debt` linked to a YNAB account or the Mortgage settings row only ever
 * links its *balance* — every other field lives on the row itself and is
 * edited independently of the source (see the schema-file comment on
 * `DEBT_SOURCES`). Returns null when there's nothing live to read (source is
 * "manual", or a linked source can't be resolved — e.g. the YNAB account
 * was closed/removed from the cache since this debt was linked).
 */
async function resolveLiveBalance(debt: DebtRow): Promise<number | null> {
  if (debt.source === "manual") return null;

  if (debt.source === "mortgage") {
    const settings = await ensureMortgageSettings();
    return settings.currentBalance;
  }

  // source === "ynab_account"
  const cache = await getCachedTransactions();
  const account = cache?.accounts.find((a) => a.id === debt.ynabAccountId);
  if (!account) return null;
  // Balance is in milliunits, same convention as everywhere else this cache
  // is read (transactions, categories) — divide down to plain dollars. YNAB
  // shows a liability account's balance as NEGATIVE when money is owed
  // (verified against a real budget: a credit card with a $23.66 balance
  // reads back as -23660 milliunits) — negate it so "debt balance" is a
  // plain positive dollar figure, matching every other DEBT_TYPES source
  // (manualBalance, MortgageSettings.currentBalance) which are always
  // positive amounts owed.
  return -account.balance / 1000;
}

async function withLiveBalance(debt: DebtRow): Promise<DebtWithLiveBalance> {
  const live = await resolveLiveBalance(debt);
  if (debt.source === "manual") {
    return { ...debt, effectiveBalance: debt.manualBalance, balanceSource: "manual" };
  }
  if (live != null) {
    return { ...debt, effectiveBalance: live, balanceSource: "live" };
  }
  return { ...debt, effectiveBalance: debt.manualBalance, balanceSource: "manual-fallback" };
}

export async function listDebtsWithLiveBalance(): Promise<DebtWithLiveBalance[]> {
  const debts = await db.query.Debt.findMany({ orderBy: desc(DebtTable.createdAt) });
  return Promise.all(debts.map(withLiveBalance));
}

export async function getDebtWithLiveBalance(
  id: string,
): Promise<DebtWithLiveBalance | undefined> {
  const debt = await db.query.Debt.findFirst({ where: eq(DebtTable.id, id) });
  if (!debt) return undefined;
  return withLiveBalance(debt);
}

/** YNAB's own liability-account type strings — verified against a real
 * budget (`creditCard` seen directly; the rest per YNAB's documented
 * account types). Deliberately excludes checking/savings/cash/asset
 * accounts, which would otherwise show up as debt-import candidates with a
 * balance sign that means the opposite thing. */
const LIABILITY_ACCOUNT_TYPES = new Set([
  "creditCard",
  "lineOfCredit",
  "otherLiability",
  "mortgage",
  "autoLoan",
  "studentLoan",
  "personalLoan",
  "medicalDebt",
  "otherDebt",
]);

/**
 * Candidate sources for the Add-Debt "Import" step — read-only, never calls
 * YNAB (reads the existing cache the same way every other page does).
 */
export async function listImportCandidates() {
  const cache = await getCachedTransactions();
  return {
    ynabAccounts: (cache?.accounts ?? []).filter(
      (a) => !a.closed && LIABILITY_ACCOUNT_TYPES.has(a.type),
    ),
    mortgageAvailable: true, // MortgageSettings is lazily created on first read, always "available"
  };
}
