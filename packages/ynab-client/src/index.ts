/**
 * Thin wrapper around the YNAB v1 REST API using plain `fetch` — deliberately
 * NOT the `ynab` npm SDK. As of API spec v1.86 (mid-2026), YNAB renamed its
 * top-level resource from "budget" to "plan": every endpoint now lives under
 * `/plans/{plan_id}/...` instead of the old `/budgets/{budget_id}/...`, and
 * the current `ynab` SDK package tracks that rename in its method/parameter
 * names. Our own UI and DB columns still say "budget"/"YNAB budget" — that's
 * what YNAB calls it in its consumer product — but every wire call here uses
 * `planId` because that's what the actual API requires. See HANDOFF.md.
 *
 * This package has zero dependency on @coinsorter/db — it only knows how to
 * talk to YNAB. Persistence/orchestration lives in @coinsorter/api so this
 * client stays reusable by a future Phase 2 export job unchanged.
 */

import { handleDemoRequest } from "./demo/handler";

const YNAB_BASE_URL = "https://api.ynab.com/v1";

export * from "./demo/fixtures";
export { resetDemoYnabState } from "./demo/handler";

export class YnabApiError extends Error {
  readonly status: number;
  readonly endpoint: string;

  constructor(message: string, status: number, endpoint: string) {
    super(message);
    this.name = "YnabApiError";
    this.status = status;
    this.endpoint = endpoint;
  }
}

export interface Plan {
  id: string;
  name: string;
}

export interface Payee {
  id: string;
  name: string;
  deleted: boolean;
}

export type ClearedStatus = "cleared" | "uncleared" | "reconciled";

/** One line of a split transaction. YNAB reports the split's own per-line
 * amount/category/memo/payee here — the parent `YnabTransaction` itself
 * carries the total amount and `categoryName: "Split"` in that case. */
export interface YnabSubtransaction {
  id: string;
  /** Milliunits — same sign convention as the parent transaction's `amount`. */
  amount: number;
  payeeId: string | null;
  payeeName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  memo: string | null;
}

export interface YnabTransaction {
  id: string;
  date: string;
  /** Milliunits — 1000 = $1.00. Inflow positive, outflow negative. */
  amount: number;
  accountId: string;
  accountName: string;
  payeeId: string | null;
  payeeName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  memo: string | null;
  cleared: ClearedStatus;
  deleted: boolean;
  /** Non-empty only when `categoryName` is YNAB's "Split" placeholder. */
  subtransactions: YnabSubtransaction[];
}

/** A recurring transaction template — YNAB's `/scheduled_transactions`
 * resource, distinct from `YnabTransaction`: it hasn't happened yet, so it
 * carries no `cleared` status, only its next scheduled occurrence date. */
export interface YnabScheduledTransaction {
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

export interface Account {
  id: string;
  name: string;
  type: string;
  closed: boolean;
  /** Milliunits, current balance. */
  balance: number;
}

export type GoalType = "TB" | "TBD" | "MF" | "NEED" | "DEBT" | null;

export interface Category {
  id: string;
  categoryGroupId: string;
  categoryGroupName: string;
  name: string;
  hidden: boolean;
  originalCategoryGroupId: string | null;
  note: string | null;
  /** Milliunits, assigned amount for the queried month. */
  budgeted: number;
  /** Milliunits, spending activity for the queried month. */
  activity: number;
  /** Milliunits, available balance for the queried month. */
  balance: number;
  goalType: GoalType;
  /** Null if no goal. */
  goalNeedsWholeAmount: boolean | null;
  /** Day of the month the goal is due, null if no goal. */
  goalDay: number | null;
  /** Null if no goal. */
  goalCadence: number | null;
  /** Null if no goal. */
  goalCadenceFrequency: number | null;
  /** Null if no goal. */
  goalCreationMonth: string | null;
  /** Milliunits, null if no goal. */
  goalTarget: number | null;
  /** DEPRECATED by YNAB — still populated on reads, but writes must use `goalTargetDate` instead (see `updateCategoryGoal`). Null if no goal. */
  goalTargetMonth: string | null;
  /** The due date for the goal, "YYYY-MM-DD". Null if no goal or not applicable to this goal type. */
  goalTargetDate: string | null;
  /** 0-100, null if no goal — YNAB's own "contribution toward goal" percentage. */
  goalPercentageComplete: number | null;
  /** Null if no goal. */
  goalMonthsToBudget: number | null;
  /** Milliunits, null if no goal. */
  goalUnderFunded: number | null;
  /** Milliunits, null if no goal. */
  goalOverallFunded: number | null;
  /** Milliunits, null if no goal. */
  goalOverallLeft: number | null;
}

export interface CategoryGroup {
  id: string;
  name: string;
  hidden: boolean;
  /**
   * NOTE: despite the name, this is NOT "true only for YNAB's system group."
   * Empirically it's also true on ordinary groups like "Spending" and
   * "Savings" (and false on custom user-created groups) — its real meaning
   * seems closer to "one of YNAB's default/starter template groups." Do
   * NOT use this to filter out "Internal Master Category" — match on name
   * instead. See HANDOFF.md.
   */
  internal: boolean;
  categories: Category[];
}

export interface MonthSummary {
  month: string;
  /** Milliunits available for "Ready to Assign". */
  toBeBudgeted: number;
  budgeted: number;
  activity: number;
  income: number;
}

/** `MonthSummary` plus that month's own budgeted/activity/balance per category — the shape `GET /months/{month}` actually returns, distinct from `getCategories()`'s always-current-month view. */
export interface MonthDetail extends MonthSummary {
  categories: Category[];
}

/** Every call this client makes is reported here so the caller can persist
 * it to `ynab_api_call_log` for rolling-hour rate-limit tracking. */
export type YnabCallLogger = (endpoint: string) => void | Promise<void>;

export interface CreateYnabClientOptions {
  personalAccessToken: string;
  onCall?: YnabCallLogger;
  /**
   * Standing project constraint (see PLAN.md): this app does not write to a
   * user's real YNAB budget without their explicit, in-the-moment
   * go-ahead. Defaults to false — every caller gets a read-only client
   * unless it deliberately opts in for one specific, approved write.
   */
  allowWrites?: boolean;
}

interface RawSubtransaction {
  id: string;
  amount: number;
  payee_id: string | null;
  payee_name: string | null;
  category_id: string | null;
  category_name: string | null;
  memo: string | null;
  deleted: boolean;
}

interface RawScheduledTransaction {
  id: string;
  date_next: string;
  amount: number;
  account_id: string;
  account_name: string;
  payee_id: string | null;
  payee_name: string | null;
  category_id: string | null;
  category_name: string | null;
  memo: string | null;
  deleted: boolean;
}

function mapScheduledTransaction(t: RawScheduledTransaction): YnabScheduledTransaction {
  return {
    id: t.id,
    dateNext: t.date_next,
    amount: t.amount,
    accountId: t.account_id,
    accountName: t.account_name,
    payeeId: t.payee_id,
    payeeName: t.payee_name,
    categoryId: t.category_id,
    categoryName: t.category_name,
    memo: t.memo,
  };
}

interface RawTransaction {
  id: string;
  date: string;
  amount: number;
  account_id: string;
  account_name: string;
  payee_id: string | null;
  payee_name: string | null;
  category_id: string | null;
  category_name: string | null;
  memo: string | null;
  cleared: ClearedStatus;
  deleted: boolean;
  subtransactions?: RawSubtransaction[];
}

function mapTransaction(t: RawTransaction): YnabTransaction {
  return {
    id: t.id,
    date: t.date,
    amount: t.amount,
    accountId: t.account_id,
    accountName: t.account_name,
    payeeId: t.payee_id,
    payeeName: t.payee_name,
    categoryId: t.category_id,
    categoryName: t.category_name,
    memo: t.memo,
    cleared: t.cleared,
    deleted: t.deleted,
    subtransactions: (t.subtransactions ?? [])
      .filter((s) => !s.deleted)
      .map((s) => ({
        id: s.id,
        amount: s.amount,
        payeeId: s.payee_id,
        payeeName: s.payee_name,
        categoryId: s.category_id,
        categoryName: s.category_name,
        memo: s.memo,
      })),
  };
}

/** The category wire shape as returned both by `/categories` (nested under
 * `category_groups[].categories`) and by `/months/{month}` (nested under
 * `month.categories`) — identical fields either way. */
interface RawCategory {
  id: string;
  category_group_id: string;
  category_group_name: string;
  name: string;
  hidden: boolean;
  deleted: boolean;
  original_category_group_id: string | null;
  note: string | null;
  budgeted: number;
  activity: number;
  balance: number;
  goal_type: GoalType;
  goal_needs_whole_amount: boolean | null;
  goal_day: number | null;
  goal_cadence: number | null;
  goal_cadence_frequency: number | null;
  goal_creation_month: string | null;
  goal_target: number | null;
  goal_target_month: string | null;
  goal_target_date: string | null;
  goal_percentage_complete: number | null;
  goal_months_to_budget: number | null;
  goal_under_funded: number | null;
  goal_overall_funded: number | null;
  goal_overall_left: number | null;
}

function mapCategory(c: RawCategory): Category {
  return {
    id: c.id,
    categoryGroupId: c.category_group_id,
    categoryGroupName: c.category_group_name,
    name: c.name,
    hidden: c.hidden,
    originalCategoryGroupId: c.original_category_group_id,
    note: c.note,
    budgeted: c.budgeted,
    activity: c.activity,
    balance: c.balance,
    goalType: c.goal_type,
    goalNeedsWholeAmount: c.goal_needs_whole_amount,
    goalDay: c.goal_day,
    goalCadence: c.goal_cadence,
    goalCadenceFrequency: c.goal_cadence_frequency,
    goalCreationMonth: c.goal_creation_month,
    goalTarget: c.goal_target,
    goalTargetMonth: c.goal_target_month,
    goalTargetDate: c.goal_target_date,
    goalPercentageComplete: c.goal_percentage_complete,
    goalMonthsToBudget: c.goal_months_to_budget,
    goalUnderFunded: c.goal_under_funded,
    goalOverallFunded: c.goal_overall_funded,
    goalOverallLeft: c.goal_overall_left,
  };
}

export function createYnabClient(opts: CreateYnabClientOptions) {
  const { personalAccessToken, onCall, allowWrites = false } = opts;

  async function request<T>(endpoint: string, init?: RequestInit): Promise<T> {
    await onCall?.(endpoint);

    // DEMO MODE: serve invented data in-process; never touch api.ynab.com.
    if (process.env.DEMO_MODE === "1") {
      return (await handleDemoRequest(endpoint, init)) as T;
    }

    const res = await fetch(`${YNAB_BASE_URL}${endpoint}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${personalAccessToken}`,
        "Content-Type": "application/json",
        ...init?.headers,
      },
    });

    if (!res.ok) {
      if (res.status === 429) {
        throw new YnabApiError(
          "YNAB rate limit exceeded (429) — 200 requests/hour",
          429,
          endpoint,
        );
      }
      const body = await res.text().catch(() => "");
      throw new YnabApiError(
        `YNAB API request to ${endpoint} failed with ${res.status}: ${body}`,
        res.status,
        endpoint,
      );
    }

    return (await res.json()) as T;
  }

  return {
    /** GET /plans — lists every plan (aka "budget") the PAT can access. */
    async listPlans(): Promise<Plan[]> {
      const json = await request<{
        data: { plans: { id: string; name: string }[] };
      }>("/plans");
      return json.data.plans;
    },

    /** GET /plans/{plan_id}/payees, matched case-insensitively by name. */
    async findPayeeByName(
      planId: string,
      name: string,
    ): Promise<Payee | undefined> {
      const json = await request<{
        data: { payees: { id: string; name: string; deleted: boolean }[] };
      }>(`/plans/${planId}/payees`);
      const needle = name.trim().toLowerCase();
      return json.data.payees.find(
        (p) => !p.deleted && p.name.trim().toLowerCase() === needle,
      );
    },

    /**
     * GET /plans/{plan_id}/payees/{payee_id}/transactions — narrowed
     * server-side to [sinceDate, untilDate] so we never pull a payee's full
     * history just to check one pay period.
     */
    async findTransactionsForPayee(
      planId: string,
      payeeId: string,
      range: { sinceDate: string; untilDate: string },
    ): Promise<YnabTransaction[]> {
      const params = new URLSearchParams({
        since_date: range.sinceDate,
        until_date: range.untilDate,
      });
      const json = await request<{ data: { transactions: RawTransaction[] } }>(
        `/plans/${planId}/payees/${payeeId}/transactions?${params.toString()}`,
      );

      return json.data.transactions
        .filter((t) => !t.deleted)
        .map(mapTransaction);
    },

    /**
     * GET /plans/{plan_id}/transactions — every transaction across every
     * account, unfiltered by payee. `sinceDate` is optional; omitting it
     * returns the plan's full history in one call.
     */
    async listAllTransactions(
      planId: string,
      sinceDate?: string,
    ): Promise<YnabTransaction[]> {
      const params = sinceDate
        ? `?${new URLSearchParams({ since_date: sinceDate }).toString()}`
        : "";
      const json = await request<{ data: { transactions: RawTransaction[] } }>(
        `/plans/${planId}/transactions${params}`,
      );

      return json.data.transactions
        .filter((t) => !t.deleted)
        .map(mapTransaction);
    },

    /**
     * GET /plans/{plan_id}/scheduled_transactions — every recurring
     * transaction template on the plan, each carrying only its next
     * scheduled occurrence date (`dateNext`). Distinct from
     * `listAllTransactions`: a scheduled transaction's not-yet-occurred
     * instance never appears there.
     */
    async listScheduledTransactions(planId: string): Promise<YnabScheduledTransaction[]> {
      const json = await request<{
        data: { scheduled_transactions: RawScheduledTransaction[] };
      }>(`/plans/${planId}/scheduled_transactions`);

      return json.data.scheduled_transactions
        .filter((t) => !t.deleted)
        .map(mapScheduledTransaction);
    },

    /** GET /plans/{plan_id}/accounts — every open and closed account on the plan. */
    async listAccounts(planId: string): Promise<Account[]> {
      const json = await request<{
        data: {
          accounts: {
            id: string;
            name: string;
            type: string;
            closed: boolean;
            balance: number;
            deleted: boolean;
          }[];
        };
      }>(`/plans/${planId}/accounts`);

      return json.data.accounts
        .filter((a) => !a.deleted)
        .map((a) => ({
          id: a.id,
          name: a.name,
          type: a.type,
          closed: a.closed,
          balance: a.balance,
        }));
    },

    /** GET /plans/{plan_id}/categories — groups + goal metadata. */
    async getCategories(planId: string): Promise<CategoryGroup[]> {
      const json = await request<{
        data: {
          category_groups: {
            id: string;
            name: string;
            hidden: boolean;
            internal: boolean;
            deleted: boolean;
            categories: RawCategory[];
          }[];
        };
      }>(`/plans/${planId}/categories`);

      return json.data.category_groups
        .filter((g) => !g.deleted)
        .map((g) => ({
          id: g.id,
          name: g.name,
          hidden: g.hidden,
          internal: g.internal,
          categories: g.categories.filter((c) => !c.deleted).map(mapCategory),
        }));
    },

    /** GET /plans/{plan_id}/months/{month} — "current" for this month's Ready to Assign. */
    async getMonth(planId: string, month = "current"): Promise<MonthSummary> {
      const json = await request<{
        data: {
          month: {
            month: string;
            to_be_budgeted: number;
            budgeted: number;
            activity: number;
            income: number;
          };
        };
      }>(`/plans/${planId}/months/${month}`);
      const m = json.data.month;
      return {
        month: m.month,
        toBeBudgeted: m.to_be_budgeted,
        budgeted: m.budgeted,
        activity: m.activity,
        income: m.income,
      };
    },

    /** GET /plans/{plan_id}/months — every month YNAB has for the plan (first-of-month strings, newest first), including future ones. */
    async listMonths(planId: string): Promise<string[]> {
      const json = await request<{
        data: { months: { month: string; deleted: boolean }[] };
      }>(`/plans/${planId}/months`);
      return json.data.months.filter((m) => !m.deleted).map((m) => m.month);
    },

    /**
     * GET /plans/{plan_id}/months/{month} — like `getMonth` but also maps
     * that response's `categories[]`, giving that month's own
     * budgeted/activity/balance per category (unlike `getCategories()`,
     * which only ever reflects the current month). `month` must be an
     * actual month string (e.g. "2026-07-01"), not "current" — needed to
     * build historical per-category metrics (average spend, etc.) across
     * more than one month.
     */
    async getMonthCategories(planId: string, month: string): Promise<MonthDetail> {
      const json = await request<{
        data: {
          month: {
            month: string;
            to_be_budgeted: number;
            budgeted: number;
            activity: number;
            income: number;
            deleted: boolean;
            categories: RawCategory[];
          };
        };
      }>(`/plans/${planId}/months/${month}`);
      const m = json.data.month;
      return {
        month: m.month,
        toBeBudgeted: m.to_be_budgeted,
        budgeted: m.budgeted,
        activity: m.activity,
        income: m.income,
        categories: m.categories.filter((c) => !c.deleted).map(mapCategory),
      };
    },

    /**
     * PATCH /plans/{plan_id}/months/{month}/categories/{category_id}.
     * IMPORTANT: `budgeted` is an ABSOLUTE value, not a delta — this method
     * reads the category's current budgeted amount first and adds `deltaMilliunits`
     * before PATCHing, so callers only ever think in terms of "add this much."
     */
    async applyCategoryBudgetDelta(
      planId: string,
      month: string,
      categoryId: string,
      deltaMilliunits: number,
    ): Promise<{ newBudgeted: number }> {
      if (!allowWrites) {
        throw new Error(
          "YNAB writes are disabled (read-only mode) — this client was created without `allowWrites: true`. " +
            "Do not enable this without the user's explicit, in-the-moment go-ahead for this specific write.",
        );
      }

      const current = await request<{
        data: { category: { budgeted: number } };
      }>(`/plans/${planId}/months/${month}/categories/${categoryId}`);

      const newBudgeted = current.data.category.budgeted + deltaMilliunits;

      await request(
        `/plans/${planId}/months/${month}/categories/${categoryId}`,
        {
          method: "PATCH",
          body: JSON.stringify({ category: { budgeted: newBudgeted } }),
        },
      );

      return { newBudgeted };
    },

    /**
     * PATCH /plans/{plan_id}/categories/{category_id} — sets a category's
     * goal fields directly (distinct from `applyCategoryBudgetDelta`, which
     * PATCHes the month-scoped `budgeted` amount, not goal configuration).
     * Only fields present on `goal` are sent, so omitted fields are left
     * untouched by YNAB rather than being cleared. Pass `goalType: null` to
     * remove the goal entirely. Returns the category as YNAB actually
     * stored it, since YNAB may normalize or reject parts of the request.
     *
     * IMPORTANT: the write schema (`SaveCategory` in YNAB's OpenAPI spec)
     * only accepts `goal_target_date` for a goal's due date — `goal_target_month`
     * is a read-only, deprecated field that YNAB still populates on GET
     * responses but silently ignores on write. Sending `goal_target_month`
     * here would carry the target amount but drop the date, per YNAB's spec.
     *
     * GROUND TRUTH (2026-09-12, confirmed by ~15 live PATCH round trips
     * against a real, empty category — see `test-set-funds-personal-goal.ts`):
     * only THREE goal fields are actually settable through this endpoint,
     * regardless of what the wider request body claims to accept:
     *   - `goal_target` (amount, milliunits) — always sticks exactly as sent.
     *   - `goal_target_date` — always sticks exactly as sent.
     *   - `goal_needs_whole_amount` (the "Refill up to" vs. accrual toggle;
     *     `false` = refill) — always sticks exactly as sent, though this
     *     method doesn't currently expose it as a param (add it if needed).
     * Everything else silently ignores the request body and keeps whatever
     * the YNAB app itself last set:
     *   - `goal_type` always comes back `"NEED"`, no matter what's sent
     *     (tried TB, TBD, NEED).
     *   - `goal_cadence`/`goal_cadence_frequency` always come back forced to
     *     `1`/`1` (monthly), even when explicitly sending `0` (one-time), `2`
     *     (weekly), `4` (every 3 months), or `13` (yearly).
     *   - `goal_day` never changes via this endpoint — sending null or a
     *     number is equally ignored; it only reflects whatever value the
     *     YNAB app set outside the API.
     * The YNAB app itself CAN set non-monthly cadence and a specific day
     * (observed via manual edits mid-session), so this looks like the
     * public API being more restrictive than the app's internal write path
     * — not a real product limitation on what a goal can be.
     */
    async updateCategoryGoal(
      planId: string,
      categoryId: string,
      goal: {
        goalType: GoalType;
        goalTarget?: number | null;
        goalTargetDate?: string | null;
        goalCadence?: number | null;
        goalCadenceFrequency?: number | null;
        goalDay?: number | null;
      },
    ): Promise<{ category: Category }> {
      if (!allowWrites) {
        throw new Error(
          "YNAB writes are disabled (read-only mode) — this client was created without `allowWrites: true`. " +
            "Do not enable this without the user's explicit, in-the-moment go-ahead for this specific write.",
        );
      }

      const body: Record<string, unknown> = { goal_type: goal.goalType };
      if ("goalTarget" in goal) body.goal_target = goal.goalTarget;
      if ("goalTargetDate" in goal) body.goal_target_date = goal.goalTargetDate;
      if ("goalCadence" in goal) body.goal_cadence = goal.goalCadence;
      if ("goalCadenceFrequency" in goal) body.goal_cadence_frequency = goal.goalCadenceFrequency;
      if ("goalDay" in goal) body.goal_day = goal.goalDay;

      const json = await request<{ data: { category: RawCategory } }>(
        `/plans/${planId}/categories/${categoryId}`,
        {
          method: "PATCH",
          body: JSON.stringify({ category: body }),
        },
      );

      return { category: mapCategory(json.data.category) };
    },
  };
}

export type YnabClient = ReturnType<typeof createYnabClient>;
