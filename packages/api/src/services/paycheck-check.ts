import { desc, eq, gt, inArray } from "drizzle-orm";

import { db } from "@coinsorter/db/client";
import type { DatePattern } from "@coinsorter/db/schema";
import {
  CheckSettings,
  lookbackToDays,
  PaycheckRule,
  PaycheckRuleMatch,
  YnabApiCallLog,
} from "@coinsorter/db/schema";
import type { YnabTransaction } from "@coinsorter/ynab-client";
import { createYnabClient } from "@coinsorter/ynab-client";

import { resolvePlanId } from "../lib/ynab-plan";
import { ensureCheckSettings } from "./check-settings";
import { getCachedTransactions } from "./ynab-transactions-cache";

const RATE_LIMIT_PER_HOUR = 200;
/** Abort before hitting the real cap, leaving headroom for the rest of the app. */
const RATE_LIMIT_SAFETY_THRESHOLD = 180;

export type CheckTrigger = "manual" | "automatic" | "opportunistic";

export interface RunPaycheckCheckResult {
  ranChecks: boolean;
  reason?: string;
  newMatches: number;
  rulesChecked: number;
}

export async function getRollingHourUsage(): Promise<number> {
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const rows = await db
    .select({ id: YnabApiCallLog.id })
    .from(YnabApiCallLog)
    .where(gt(YnabApiCallLog.calledAt, oneHourAgo));
  return rows.length;
}

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Whether `dateStr` (YYYY-MM-DD) falls within `toleranceDays` of any of the
 * rule's expected days-of-month. Simplified: compares day-of-month directly,
 * so it doesn't handle a tolerance window that spans a month boundary (e.g.
 * day 31 with a 3-day tolerance reaching into the 1st-3rd of the next
 * month). Acceptable for typical semi-monthly payroll dates; revisit if a
 * rule ever needs an edge-of-month day.
 */
function matchesDatePattern(dateStr: string, pattern: DatePattern): boolean {
  const dayOfMonth = Number(dateStr.slice(8, 10));
  return pattern.days.some((d) => Math.abs(dayOfMonth - d) <= pattern.toleranceDays);
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** `*` matches any run of characters (including none); everything else is
 * literal. Case-insensitive and anchored to the whole payee name (not a
 * substring search), so a pattern only matches what it looks like it should. */
function wildcardToRegExp(pattern: string): RegExp {
  const segments = pattern.split("*").map(escapeRegExp);
  return new RegExp(`^${segments.join(".*")}$`, "i");
}

/**
 * `rule.memoPattern` uses the same `*`-wildcard syntax as `payeeName`, with
 * one deliberate special case: a bare `*` means "memo is not blank" rather
 * than a literal any-including-blank match. A wildcard search has nothing
 * meaningful to say about a memo that isn't there, so treat it as shorthand
 * for "there is one" instead of also accepting no memo at all.
 *
 * An empty pattern (the default) preserves the original hardcoded behavior:
 * require a genuinely blank memo — same convention as `isDistributableInflow`
 * on the Transactions page. A blank memo means nobody's annotated this
 * transaction yet, so it's still a fresh candidate.
 */
function matchesMemoPattern(memo: string | null | undefined, pattern: string): boolean {
  const trimmedMemo = memo?.trim() ?? "";
  const trimmedPattern = pattern.trim();

  if (trimmedPattern === "") return trimmedMemo === "";
  if (trimmedPattern === "*") return trimmedMemo !== "";
  return wildcardToRegExp(trimmedPattern).test(trimmedMemo);
}

async function findTransactionsForExactPayee(
  ynab: ReturnType<typeof createYnabClient>,
  planId: string,
  payeeName: string,
  range: { sinceDate: string; untilDate: string },
): Promise<YnabTransaction[]> {
  const payee = await ynab.findPayeeByName(planId, payeeName);
  if (!payee) return [];
  return ynab.findTransactionsForPayee(planId, payee.id, range);
}

/**
 * A rule's payee name may contain `*` — useful for a payee whose name isn't
 * stable across transactions (e.g. a bank/YNAB-appended per-transfer
 * reference: "Appx Software Payroll asdf-tawerasd=gadsfsdf"), which would
 * otherwise register as a brand-new distinct payee every time and never
 * match an exact-name rule. There's no server-side wildcard payee search, so
 * this pulls every transaction since `sinceDate` in one call and filters by
 * payee name client-side, rather than resolving to one payee id first.
 */
async function findTransactionsForWildcardPayee(
  ynab: ReturnType<typeof createYnabClient>,
  planId: string,
  pattern: string,
  sinceDate: string,
): Promise<YnabTransaction[]> {
  const regex = wildcardToRegExp(pattern);
  const transactions = await ynab.listAllTransactions(planId, sinceDate);
  return transactions.filter((tx) => tx.payeeName != null && regex.test(tx.payeeName));
}

/**
 * The single place that ever talks to YNAB for paycheck detection. Every
 * trigger path (manual "Check Rules" button, a single rule's own "Check
 * Now", opportunistic check-if-due, daily Vercel Cron) calls this and only
 * this — see HANDOFF.md for why. `ruleId` scopes a check to one rule
 * (checked regardless of its active flag, since clicking its own button is
 * itself an explicit request); omitted, it checks every active rule.
 */
export async function runPaycheckCheck(params: {
  triggeredBy: CheckTrigger;
  ruleId?: string;
}): Promise<RunPaycheckCheckResult> {
  const { triggeredBy, ruleId } = params;

  const usage = await getRollingHourUsage();
  if (usage >= RATE_LIMIT_SAFETY_THRESHOLD) {
    return {
      ranChecks: false,
      reason: `Rate limit near cap (${usage}/${RATE_LIMIT_PER_HOUR} calls in the last hour) — skipped.`,
      newMatches: 0,
      rulesChecked: 0,
    };
  }

  const ynabPat = process.env.YNAB_PAT;
  if (!ynabPat) throw new Error("Missing YNAB_PAT environment variable");

  const ynab = createYnabClient({
    personalAccessToken: ynabPat,
    onCall: async (endpoint) => {
      await db.insert(YnabApiCallLog).values({ endpoint, triggeredBy, paycheckRuleId: ruleId });
    },
  });

  const planId = await resolvePlanId(ynab);

  const rulesToCheck = ruleId
    ? await db.select().from(PaycheckRule).where(eq(PaycheckRule.id, ruleId))
    : await db.select().from(PaycheckRule).where(eq(PaycheckRule.isActive, true));

  const untilDate = toIsoDate(new Date());

  let newMatches = 0;
  for (const rule of rulesToCheck) {
    const lookbackDays = lookbackToDays(rule.lookbackAmount, rule.lookbackUnit);
    const sinceDate = toIsoDate(new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000));

    const transactions = rule.payeeName.includes("*")
      ? await findTransactionsForWildcardPayee(ynab, planId, rule.payeeName, sinceDate)
      : await findTransactionsForExactPayee(ynab, planId, rule.payeeName, { sinceDate, untilDate });

    for (const tx of transactions) {
      if (tx.amount <= 0) continue; // paychecks are inflows
      if (!matchesDatePattern(tx.date, rule.datePattern)) continue;
      if (!matchesMemoPattern(tx.memo, rule.memoPattern)) continue;

      const existing = await db.query.PaycheckRuleMatch.findFirst({
        where: eq(PaycheckRuleMatch.ynabTransactionId, tx.id),
      });
      if (existing) continue; // idempotency guard

      await db.insert(PaycheckRuleMatch).values({
        paycheckRuleId: rule.id,
        ruleNameSnapshot: rule.name,
        payeeNameSnapshot: rule.payeeName,
        ynabTransactionId: tx.id,
        ynabBudgetId: planId,
        transactionDate: tx.date,
        amountMilliunits: tx.amount,
      });
      newMatches++;
    }
  }

  if (triggeredBy === "automatic") {
    const settings = await ensureCheckSettings();
    await db
      .update(CheckSettings)
      .set({ lastAutomaticCheckAt: new Date() })
      .where(eq(CheckSettings.id, settings.id));
  }

  return { ranChecks: true, newMatches, rulesChecked: rulesToCheck.length };
}

/**
 * Reads persisted matches, then re-applies the SAME `matchesMemoPattern`
 * check `runPaycheckCheck` uses when first creating a match — against each
 * match's rule's own `memoPattern`, not a hardcoded blank-memo rule: a
 * still-pending ("matched") match whose transaction's memo no longer
 * satisfies its rule's condition (e.g. someone annotated it in YNAB in a way
 * that no longer qualifies) is filtered back out here rather than staying
 * stuck as an actionable match forever. Cross-checks the cached transaction
 * snapshot only — no live YNAB call — so the memo has to be picked up by an
 * explicit transactions refresh first. Already-previewed/distributed
 * matches are history and stay regardless of memo, since they're no longer
 * "pending" — see `isQualifiedMatch` on the Distribution page. A match whose
 * rule has since been deleted has no pattern left to consult, so it falls
 * back to the original "blank memo only" default rather than guessing one.
 */
export async function listPaycheckMatches() {
  const matches = await db.query.PaycheckRuleMatch.findMany({
    orderBy: desc(PaycheckRuleMatch.matchedAt),
    limit: 50,
  });

  const cached = await getCachedTransactions();
  if (!cached) return matches;

  const memoById = new Map(cached.transactions.map((t) => [t.id, t.memo]));

  const ruleIds = [
    ...new Set(
      matches
        .map((m) => m.paycheckRuleId)
        .filter((id): id is string => id != null),
    ),
  ];
  const rules = ruleIds.length
    ? await db.select().from(PaycheckRule).where(inArray(PaycheckRule.id, ruleIds))
    : [];
  const memoPatternByRuleId = new Map(rules.map((r) => [r.id, r.memoPattern]));

  return matches.filter((m) => {
    if (m.status !== "matched") return true;
    const memo = memoById.get(m.ynabTransactionId);
    const memoPattern = m.paycheckRuleId ? (memoPatternByRuleId.get(m.paycheckRuleId) ?? "") : "";
    return matchesMemoPattern(memo, memoPattern);
  });
}
