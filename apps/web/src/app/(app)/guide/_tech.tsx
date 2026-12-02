"use client";

import type { Topic } from "./_layout";
import { TopicLayout } from "./_layout";
import {
  card,
  Code,
  Discrepancy,
  Example,
  Feature,
  GuideSection,
  Limits,
  Planned,
  Rows,
  SimpleTable,
  Tip,
} from "./_ui";

export const SPEC_TOPICS: Topic[] = [
  {
    id: "f1",
    label: "Accounts layer",
    group: "Capabilities",
  },
  {
    id: "f2",
    label: "Income detection",
  },
  {
    id: "f3",
    label: "Income → budget",
  },
  {
    id: "f4",
    label: "Target goals",
  },
  {
    id: "f5",
    label: "Dynamic funds",
  },
  {
    id: "f6",
    label: "Funds day",
  },
  {
    id: "f7",
    label: "Sweep day",
  },
  {
    id: "f8",
    label: "Templates & options",
  },
  {
    id: "f9",
    label: "Audit log",
  },
  {
    id: "f10",
    label: "Schedule",
  },
  {
    id: "f11",
    label: "Reserves",
  },
  {
    id: "f12",
    label: "Transactions",
  },
  {
    id: "f13",
    label: "Investments",
  },
  {
    id: "f14",
    label: "Mortgage",
  },
  {
    id: "f15",
    label: "Exchange",
  },
  {
    id: "f16",
    label: "Development pages",
  },
  {
    id: "f17",
    label: "Home",
  },
  {
    id: "d1",
    label: "Page layout",
    group: "Distribution internals",
  },
  {
    id: "d2",
    label: "Rules",
  },
  {
    id: "d3",
    label: "Matches",
  },
  {
    id: "d4",
    label: "Distribute form",
  },
  {
    id: "d5",
    label: "Templates",
  },
  {
    id: "d6",
    label: "Direct distribution",
  },
  {
    id: "d7",
    label: "Distribution log",
  },
  {
    id: "d8",
    label: "Funds Day Transfer",
  },
  {
    id: "d9",
    label: "Sweep Budgets",
  },
  {
    id: "d10",
    label: "Statuses & side effects",
  },
];

export const REFERENCE_TOPICS: Topic[] = [
  { id: "r1", label: "Page & route index", icon: "list" },
  { id: "r2", label: "Glossary", icon: "book" },
];

export function SpecsTab({
  active,
  onSelect,
}: {
  active: string;
  onSelect: (id: string) => void;
}) {
  return (
    <GuideSection
      id="specs"
      title="Capability specs"
      subtitle="What each capability does in the code: where it lives, the formulas, triggers, side effects and limits. Capabilities follow the original feature map; Distribution internals covers the Distribution page in detail."
    >
      <TopicLayout
        topics={SPEC_TOPICS}
        active={active}
        onSelect={onSelect}
        label="Spec topics"
      >
        {/* 1 */}
        <Feature id="f1" num={1} name="Accounts layer" status="partial">
          <Rows
            rows={[
              ["Purpose", "Source of transactions and balances."],
              [
                "Where it lives",
                <>
                  <Code>packages/ynab-client/src/index.ts</Code>,{" "}
                  <Code>services/ynab-transactions-cache.ts</Code> (accounts +
                  transactions + scheduled transactions),{" "}
                  <Code>services/ynab-cache.ts</Code> (categories + Ready to
                  Assign).
                </>,
              ],
              [
                "Data sources",
                "YNAB only (paid app, PAT). Schwab is a separate, investments-only source.",
              ],
              [
                "Trigger",
                "Gear menu Refresh, hourly opportunistic refresh on app load. Pages read cached rows only.",
              ],
              [
                "Config",
                <>
                  <Code>YNAB_PAT</Code>, <Code>YNAB_BUDGET_ID</Code>,{" "}
                  <Code>app_settings.ynabAutoRefreshEnabled</Code>.
                </>,
              ],
            ]}
          />
          <Discrepancy>
            <p>
              The map offers &ldquo;YNAB <em>or</em> Plaid free tier / similar
              aggregator.&rdquo; Only YNAB is implemented. There is no Plaid (or
              any aggregator) code, dependency or env var.
            </p>
          </Discrepancy>
          <Planned>
            <p>Plaid / free aggregator account source.</p>
          </Planned>
          <Limits
            items={[
              "A 429 from YNAB bans the token for an hour; the 180-call guard exists to prevent that, but only checks/auto-refresh consult it — manual refresh buttons do not.",
              "After a REAL write (distribution, transfer, sweep), the cached category balances are not patched; they stay at pre-write values until the next refresh. Only goal edits patch the cache from YNAB's response. In Local Testing mode, previewed deltas are overlaid on the cache instead.",
            ]}
          />
        </Feature>

        {/* 2 */}
        <Feature
          id="f2"
          num={2}
          name="Transactions → income detection"
          status="live"
        >
          <Rows
            rows={[
              [
                "Purpose",
                "Recognise a paycheck by its pattern so it can be distributed.",
              ],
              [
                "Where it lives",
                <>
                  <Code>services/paycheck-check.ts</Code> →{" "}
                  <Code>runPaycheckCheck()</Code> (the ONLY place that detects
                  paychecks); rules schema{" "}
                  <Code>packages/db/src/schema/paycheck-rules.ts</Code>; UI{" "}
                  <Code>/distribution</Code> (Rules list, Add Rule dialog).
                </>,
              ],
              [
                "A rule contains",
                <>
                  <Code>payeeName</Code> (case-insensitive, whole-name match;{" "}
                  <Code>*</Code> is a wildcard), <Code>memoPattern</Code> (empty
                  = memo must be blank; <Code>*</Code> = memo must be non-blank;
                  otherwise wildcard match), <Code>datePattern</Code> (
                  <Code>monthly_days</Code>: list of days-of-month plus{" "}
                  <Code>toleranceDays</Code> 0–15),{" "}
                  <Code>lookbackAmount/Unit</Code> (default 45 days; months
                  count as 30 days), <Code>isActive</Code>, and an optional
                  split template.
                </>,
              ],
              [
                "Logic",
                <>
                  For each rule: fetch candidate transactions since the lookback
                  start (exact payee → payee-transactions endpoint; wildcard
                  payee → ALL transactions since the date, filtered locally).
                  Keep only inflows (<Code>amount &gt; 0</Code>) whose
                  day-of-month is within tolerance of a listed day and whose
                  memo satisfies the pattern. Insert a{" "}
                  <Code>paycheck_rule_match</Code> unless that YNAB transaction
                  id already exists (unique key = idempotency).
                </>,
              ],
              [
                "Triggers",
                "Gear menu Check Rules button (manual; active rules only), on-load opportunistic check, daily 13:00 UTC cron — the last two only when Automatic check is on. (A per-rule check endpoint exists but no button calls it.)",
              ],
              [
                "Outputs",
                "New 'matched' rows. No YNAB change. YNAB transactions are never tagged or altered.",
              ],
              [
                "Logging",
                "Every YNAB call is logged to ynab_api_call_log with trigger type; a match keeps rule-name and payee snapshots.",
              ],
              [
                "Second path",
                <>
                  <Code>isDistributableInflow()</Code> (Transactions/Home): any
                  transaction categorised &ldquo;Inflow: Ready to Assign&rdquo;,
                  positive amount, blank memo gets a Distribute button — a{" "}
                  <em>direct distribution</em> that involves no rule.
                </>,
              ],
            ]}
          />
          <Example>
            <p>
              Rule: payee <Code>Acme Payroll*</Code>, days <Code>[1, 16]</Code>,
              tolerance 3. A $2,150.00 deposit from &ldquo;Acme Payroll
              ref-8841&rdquo; dated the 14th: |14 − 16| = 2 ≤ 3 and memo blank →
              matched. A deposit on the 20th: |20 − 16| = 4 &gt; 3 → ignored.
            </p>
          </Example>
          <Limits
            items={[
              "Day-of-month tolerance does not wrap across month boundaries (day 31 ± 3 never reaches the 1st–3rd).",
              "Pending matches are hidden from the list if their transaction later gets a memo that no longer satisfies the rule (checked against the cached transaction snapshot; needs a transactions refresh).",
              "Only the 50 most recent matches are listed.",
              "A wildcard payee costs one all-transactions call per rule per check.",
              "Automatic checking is OFF by default — nothing is detected in the background until you enable it.",
            ]}
          />
        </Feature>

        {/* 3 */}
        <Feature
          id="f3"
          num={3}
          name="Income → budget system (auto-distribution)"
          status="partial"
        >
          <Rows
            rows={[
              [
                "Purpose",
                "Turn income into budgeted amounts in YNAB categories.",
              ],
              [
                "Where it lives",
                <>
                  <Code>services/distribution.ts</Code> (
                  <Code>applyDistribution</Code>,{" "}
                  <Code>reverseDistribution</Code>
                  ), <Code>services/direct-distribution.ts</Code>,{" "}
                  <Code>lib/apply-splits-sequentially.ts</Code>; UI{" "}
                  <Code>/distribution</Code> “Unassigned matches” →{" "}
                  <Code>/distribution/[matchId]</Code>,{" "}
                  <Code>distribute-form.tsx</Code>,{" "}
                  <Code>category-split-grid.tsx</Code>.
                </>,
              ],
              [
                "Inputs",
                "A match (or a Ready-to-Assign transaction) and the per-category amounts you enter, optionally pre-filled by the rule's template. You may assign less than the full amount (the submission total is what you assigned), but not more: the form disables Distribute when Still Available is negative. See Distribution internals for the full form.",
              ],
              [
                "Logic",
                <>
                  Fetch current month; create history + split rows (with
                  balance-before/after from the cache); then for each split in
                  order call{" "}
                  <Code>
                    applyCategoryBudgetDelta(planId, month, categoryId, +amount)
                  </Code>
                  , stopping at the first failure. YNAB&rsquo;s PATCH takes an
                  absolute <Code>budgeted</Code>, so the client reads then
                  writes (read-modify-write).
                </>,
              ],
              [
                "Outputs / side effects",
                "Real: budgeted += amount per category (money comes out of Ready to Assign). Local: history/split rows; match status matched → distributed (or error); a 'Processed - YYYYMMDDHHSSA' memo is stored on the match only — never sent to YNAB.",
              ],
              [
                "Statuses",
                "previewed (Local Testing) · applying · applied · failed (partial) · reversed · reverse_failed",
              ],
            ]}
          />
          <Discrepancy>
            <p>
              The map says every matching income transaction{" "}
              <em>automatically</em> triggers a distribution. In the code a
              match is detected automatically (if enabled), but{" "}
              <strong>the distribution itself always needs a click</strong>: the
              cron and opportunistic paths only call{" "}
              <Code>runPaycheckCheck</Code>. The template pre-fills the amounts
              but is &ldquo;not an auto-apply.&rdquo;
            </p>
            <p>
              The map also says amounts are dispersed &ldquo;based on target
              goals.&rdquo; Goals only feed optional quick-fill buttons (see
              #8); there is no allocation rule engine (
              <Code>distribution_rule_config</Code> is an unused placeholder,
              per PLAN.md an explicitly deferred product decision).
            </p>
          </Discrepancy>
          <Limits
            items={[
              "Writes are sequential, one PATCH per split (rate-limit friendly). A failure mid-way leaves earlier splits applied; the row becomes 'failed' and shows which splits went through.",
              "A match that has distribution history cannot be deleted.",
              "A direct distribution is one-shot: reversing it does not re-open the source transaction.",
            ]}
          />
        </Feature>

        {/* 4 */}
        <Feature id="f4" num={4} name="Target goals (scheduled)" status="live">
          <Rows
            rows={[
              [
                "Purpose",
                "Each category's YNAB goal (target amount + cadence/date) is the planning basis for bills, credit cards, subscriptions, provisions, reserves and funds.",
              ],
              [
                "Where it lives",
                <>
                  Goal fields cached in <Code>ynab_category_cache</Code>; math
                  in <Code>goal-category-table.tsx</Code> (
                  <Code>goalPeriodAmounts</Code>, <Code>goalTargetTotal</Code>)
                  and its server twin{" "}
                  <Code>packages/api/src/lib/goal-math.ts</Code>; writes via{" "}
                  <Code>services/set-category-goal-targets.ts</Code>.
                </>,
              ],
              [
                "Groups used",
                <>
                  Matched by exact YNAB group name: Credit Card Payments, Bills,
                  Subscriptions, Provisions, Reserves, Funds (Schedule page);
                  Spending and Savings (transfer/sweep); Reserves → Emergency /
                  Retirement.
                </>,
              ],
              [
                "Formulas",
                <>
                  Recurring goal (MF / NEED / DEBT):{" "}
                  <Code>perDay = target ÷ cycleDays</Code>; weekly = perDay × 7;
                  monthly = perDay × 30.44; yearly = perDay × 365.25. Cycle
                  days: monthly 30.44 × freq; weekly 7 × freq; yearly 365.25 ×
                  freq; cadence 3–12 = 30.44 × (cadence − 1); cadence 14 =
                  730.5. One-time by-date goal (TBD, or cadence 0 with a date):
                  perDay = amount left ÷ days until the date (null if overdue or
                  funded). Goals with no date (TB) have no amortised amount.
                  Bi-weekly = weekly × 2.
                </>,
              ],
              [
                "Writes",
                "Editing a Target (Schedule in Edit Mode, or Budget → Save) PATCHes the real YNAB goal_target (goal type is re-sent because YNAB requires it; date/cadence are not touched). The cache is patched from YNAB's response (all goal fields) instead of re-fetching.",
              ],
            ]}
          />
          <Example>
            <p>
              Groceries: NEED goal, $150 per week → weekly $150.00, monthly 150
              ÷ 7 × 30.44 = $652.29, yearly $7,821.43 (rounded). A $1,200 yearly
              insurance goal → weekly $23.01, monthly $100.00 (= 1200 ÷ 365.25 ×
              30.44).
            </p>
          </Example>
          <Limits
            items={[
              "The client and server copies of goal math are duplicated on purpose (apps/web cannot be imported by packages/api). Keep them in sync.",
              "Funds categories' own YNAB goals are not used for the Funds figures on Schedule/Budget; see #5.",
              "Goal writes happen one PATCH per category; Local Testing stores overrides in local_testing_category_goal_override instead.",
            ]}
          />
        </Feature>

        {/* 5 */}
        <Feature id="f5" num={5} name="Dynamic funds control" status="partial">
          <Rows
            rows={[
              [
                "Purpose",
                "Keep each Funds category sized to feed the Spending categories wired to it.",
              ],
              [
                "Where it lives",
                <>
                  Wires: <Code>reservoir_rule</Code> (table name is historical)
                  edited on the Distribution wiring diagram (
                  <Code>wiring-diagram.tsx</Code>) and Budget page; math{" "}
                  <Code>computeWiredGoalByHubId</Code> and{" "}
                  <Code>withComputedFundsGoals</Code> in{" "}
                  <Code>goal-category-table.tsx</Code>; Budget page{" "}
                  <Code>budget/page-client.tsx</Code>.
                </>,
              ],
              [
                "Logic",
                <>
                  Funds goal (monthly) = Σ over wired Spending categories of
                  (their monthly amortised goal, or the Budget page&rsquo;s
                  unsaved what-if value) × <strong>Overage Multiplier</strong>.
                  Wires are one Spending category → one Funds category; a Funds
                  category can back many Spending categories.
                </>,
              ],
              [
                "Config",
                <>
                  <Code>app_settings.budgetOverageMultiplier</Code> (double,
                  default <strong>1.0</strong>), edited as &ldquo;Overage
                  Multiplier&rdquo; on Budget (or &ldquo;Funds Multiplier&rdquo;
                  on the wiring diagram). Persisted when you Save on Budget.
                </>,
              ],
              [
                "Outputs",
                "Display everywhere (Schedule's Funds table, quick-fill buttons, diagrams). Budget → Save writes each changed Funds category's real YNAB goal_target to this computed monthly figure (explicitly authorised standing exception to read-only testing).",
              ],
            ]}
          />
          <Example>
            <p>
              Groceries $100/week and Restaurants $50/week are wired to Funds
              &ldquo;Food&rdquo;. Monthly: 100 ÷ 7 × 30.44 = $434.86 and 50 ÷ 7
              × 30.44 = $217.43 → sum $652.29. With multiplier 1.15 → Food goal
              = $750.13 per month. With the default 1.0 → $652.29.
            </p>
          </Example>
          <Planned>
            <p>Activity-driven adjustment of the multiplier / fund amounts.</p>
          </Planned>
        </Feature>

        {/* 6 */}
        <Feature
          id="f6"
          num={6}
          name="Funds distribution day (Funds Day Transfer)"
          status="live"
        >
          <Rows
            rows={[
              [
                "Purpose",
                "Move money from each Funds category into its wired Spending categories on a schedule.",
              ],
              [
                "Where it lives",
                <>
                  Rule table <Code>transfer_rule</Code>; history{" "}
                  <Code>transfer_history</Code>; engine{" "}
                  <Code>services/transfer-history.ts</Code> (
                  <Code>logTransfer</Code>, <Code>reverseTransfer</Code>
                  ); cron port <Code>runScheduledTransfers</Code> in{" "}
                  <Code>services/scheduled-money-moves.ts</Code>; manual UI{" "}
                  <Code>transfer-section.tsx</Code>.
                </>,
              ],
              [
                "Inputs",
                "Rules: name, cadence weekly|monthly, day of week (0=Sun) or day of month, scalarPercent (integer 0–1000, default 100), active flag (default on). Wires from reservoir_rule. Cached category goals.",
              ],
              [
                "Logic",
                <>
                  For each wire: amount = the <em>Spending</em> category&rsquo;s
                  own goal amortised to the rule&rsquo;s period (weekly or
                  monthly) × scalarPercent ÷ 100, rounded; skip if ≤ 0 or no
                  goal. YNAB writes per split: Funds budgeted −= amount, then
                  Spending budgeted += amount (if the second leg fails the first
                  is compensated).
                </>,
              ],
              [
                "Triggers",
                "'Manually Trigger' button (confirmation dialog shows every line item) or the daily 14:00 UTC cron when the rule is active and today matches its day (weekday equality or day-of-month equality).",
              ],
              [
                "Outputs",
                "Real: two budgeted-amount changes per split. A transfer_history row with per-split balance-before/after for the Spending side.",
              ],
              [
                "Reversal",
                "Reverse issues the opposite writes against the same YNAB month recorded on the row (not 'current').",
              ],
            ]}
          />
          <Example>
            <p>
              Weekly rule, scalar 110, wires Groceries ($100/wk goal) and
              Restaurants ($50/wk goal) from Funds &ldquo;Food&rdquo;: Groceries
              100 × 1.10 = $110.00, Restaurants 50 × 1.10 = $55.00, total
              $165.00 moved Funds → Spending. If the Food goal was set with a
              1.15 multiplier ($172.50/week-equivalent), $7.50 per week (5% of
              $150) stays behind in the fund.
            </p>
          </Example>
          <Limits
            items={[
              "'Biweekly' is not an option for transfers (weekly or monthly only).",
              "No same-day de-duplication guard was found: pressing Manually Trigger and then the cron firing the same day would transfer twice.",
              "Monthly rule with day 29–31 never fires in shorter months (strict date equality, no catch-up for missed cron days).",
              "The cron uses cached balances/goals, which can be up to an hour+ old.",
              "Multiple active rules each run independently and are reported separately in the cron's JSON response. The Distribution page only shows and edits the first rule (and creates a default 'Funds Day' rule if none exists).",
              "The page requires the Funds Multiplier to stay at least 0.10 above the rule's scalar (see Distribution internals in this tab list); the server and cron do not check this.",
            ]}
          />
        </Feature>

        {/* 7 */}
        <Feature id="f7" num={7} name="Sweep day (Sweep Budgets)" status="live">
          <Rows
            rows={[
              [
                "Purpose",
                "Move each Spending category's leftover above its goal into savings, carving 20% into Reserves on the way.",
              ],
              [
                "Where it lives",
                <>
                  <Code>services/sweep-history.ts</Code> (<Code>logSweep</Code>,{" "}
                  <Code>reverseSweep</Code>),{" "}
                  <Code>services/sweep-reserves.ts</Code> (
                  <Code>SWEEP_RESERVE_PERCENT = 20</Code>), settings{" "}
                  <Code>services/sweep-settings.ts</Code>; tables{" "}
                  <Code>sweep_settings</Code>, <Code>savings_sweep_rule</Code>,{" "}
                  <Code>sweep_history</Code>; cron port{" "}
                  <Code>runScheduledSweep</Code>; UI{" "}
                  <Code>sweep-section.tsx</Code>; per-category Sweep checkbox on
                  Budget.
                </>,
              ],
              [
                "Inputs",
                "A Spending category is swept only if sweepEnabled (Budget checkbox) AND it is wired to a Savings category AND the Sweep master toggle is on.",
              ],
              [
                "Logic",
                <>
                  excess = max(0, balance − goalTarget). Reserve cut = 20% of
                  excess, rounded to a whole cent, split between the “Reserves”
                  group&rsquo;s “Emergency” (gets the rounded half) and
                  “Retirement” (gets the remainder). Savings share = excess −
                  cut. The server recomputes the cut itself; a client cannot
                  dictate it. If either Reserves category is missing from the
                  cache, the sweep throws before logging or writing anything.
                </>,
              ],
              [
                "YNAB writes (per split)",
                "Spending −= excess; Savings += excess − cut; Emergency += half of cut; Retirement += other half. All legs of a split are all-or-nothing (earlier legs are undone if a later one fails).",
              ],
              [
                "Config",
                <>
                  <Code>sweep_settings</Code>: enabled (default on), cadence
                  weekly|biweekly|monthly (default monthly), day of week / day
                  of month plus an optional second day of month (default empty),
                  targetGroupName (default
                  &ldquo;Spending&rdquo;). The 20% is a code constant — no
                  setting, no migration needed to change it.
                </>,
              ],
              [
                "Triggers",
                "Manually Trigger or the daily 14:00 UTC cron when enabled and today matches. Because the day fields start empty, the cron does nothing until you configure a day.",
              ],
              [
                "Reversal",
                "Opposite legs in reverse order, against the stored YNAB month. Entries logged before the Reserves cut existed keep their original two-leg shape.",
              ],
            ]}
          />
          <Example>
            <p>
              Groceries balance $182.00, goal target $150.00 → excess $32.00.
              Cut 20% = $6.40 → Emergency $3.20, Retirement $3.20; Savings gets
              $25.60.
            </p>
            <p>
              Rounding case: excess $33.33 → cut = $6.67 (rounded to cents) →
              Emergency $3.34, Retirement $3.33, Savings $26.66.
            </p>
          </Example>
          <Limits
            items={[
              "A 'biweekly' cadence has no anchor date, so the cron never runs it automatically (manual trigger only).",
              "Same no-dedupe and strict-date caveats as the Funds Day Transfer.",
              "The History list on the page shows the 20 most recent sweeps.",
            ]}
          />
        </Feature>

        {/* 8 */}
        <Feature
          id="f8"
          num={8}
          name="Distribution templates & options"
          status="partial"
        >
          <Rows
            rows={[
              [
                "Purpose",
                "Make a recurring paycheck split quick and repeatable.",
              ],
              [
                "Where it lives",
                <>
                  <Code>
                    paycheck_rule.templateSplits / hiddenCategoryGroupIds /
                    hiddenCategoryIds
                  </Code>
                  ; <Code>rule-template-form.tsx</Code>;{" "}
                  <Code>category-split-grid.tsx</Code>;{" "}
                  <Code>goalPeriodSeededAmounts</Code> /{" "}
                  <Code>remainingGoalSeededAmounts</Code>.
                </>,
              ],
              [
                "Available methods",
                <>
                  <strong>Specific amounts</strong> (type per category).{" "}
                  <strong>Goal matching:</strong> quick-fill buttons Weekly /
                  Bi-Weekly / Monthly Goals (amortised goal, skipping categories
                  already fully funded this cycle) and Remaining Goal (target −
                  balance, ≥ 0). <strong>Scaling:</strong> Scale % multiplies
                  the current amounts. <strong>Even spread:</strong> Split adds
                  an even share of a dollar amount across the visible
                  categories. <strong>Focus:</strong> hide whole groups or
                  individual categories from the grid (template remembers the
                  hidden set).
                </>,
              ],
              [
                "Default",
                "The rule's saved template pre-fills the form; Save Template stores the current grid. Editing the live form never changes the template until you save it.",
              ],
            ]}
          />
          <Planned>
            <p>
              <strong>Reserves setting</strong> as a percentage of the
              distribution (e.g. exactly 10%) or a flat amount per paycheck
              (e.g. $100). No such setting exists: you can add an amount to a
              Reserves category by hand or in a template, but nothing computes
              it as a percent/flat rule.
            </p>
          </Planned>
        </Feature>

        {/* 9 */}
        <Feature id="f9" num={9} name="Audit log" status="live">
          <Rows
            rows={[
              [
                "Purpose",
                "A record of every money move, with before/change/after, and the ability to undo.",
              ],
              [
                "Where it lives",
                <>
                  Distribution Log on <Code>/distribution</Code> (
                  <Code>distribution-log.tsx</Code>,{" "}
                  <Code>log-entry-card.tsx</Code>,{" "}
                  <Code>services/distribution-log.ts</Code>); Transfer and Sweep
                  history inside their sections; combined feed on{" "}
                  <Code>/transactions</Code> (
                  <Code>services/assignment-log.ts</Code>
                  ).
                </>,
              ],
              [
                "What is logged",
                "Paycheck distributions, direct (Ready to Assign) distributions, Funds Day Transfers, Sweeps — including cron-run ones (tagged only in the API-call log as 'automatic'; the history row itself does not record who triggered it).",
              ],
              [
                "Before / change / after",
                "Distribution and direct splits: the category's own balance before and after. Transfer: the Spending (receiving) side. Sweep: the Savings side, after only its 80% share; each Reserves leg is stored as reserveAllocations. Rows from before these columns existed show no before/after.",
              ],
              [
                "Reversal",
                "Reverse on any entry. 'previewed' = local-only status change. 'applied'/'failed' = real opposite writes for the splits that actually applied; success → 'reversed'; partial failure → 'reverse_failed' (never silently 'reversed'). Reversing a rule-based distribution also returns its match to 'matched' so it can be redone.",
              ],
              [
                "Delete",
                "Testing-only hard delete is refused unless the row is previewed/reversed — applied/failed/reverse_failed rows are the only proof money moved.",
              ],
            ]}
          />
          <Limits
            items={[
              "Sweep/Transfer reversal and the Local Testing cleanup only make sense for the rows' recorded YNAB month — if the budget was changed by hand afterwards, reversal simply subtracts the original amounts.",
              "Feeds are capped: Distribution log 100 per kind, Transactions assignment feed 200 per kind, Sweep list 20.",
              "'All logged actions are reversible' holds for statuses applied, failed, applying and previewed; reversed and reverse_failed entries cannot be reversed again.",
            ]}
          />
        </Feature>

        {/* 10 */}
        <Feature id="f10" num={10} name="Schedule" status="partial">
          <Rows
            rows={[
              [
                "Purpose",
                "See and edit what each planned category costs per week / month / year, grouped by type.",
              ],
              [
                "Where it lives",
                <>
                  <Code>schedule/page-client.tsx</Code>,{" "}
                  <Code>GoalCategoryTable</Code>,{" "}
                  <Code>CategoryTotalsSummary</Code> (
                  <Code>goal-category-table.tsx</Code>); hide-list router{" "}
                  <Code>router/schedule.ts</Code>.
                </>,
              ],
              [
                "Sections",
                "Credit Cards, Bills, Subscriptions, Provisions, Reserves, Funds — each its own table, plus an 'All' tab with a grand total. Rows grouped by cadence (e.g. Monthly, Every 6 months, Yearly, By target date).",
              ],
              [
                "Data",
                "YNAB category goals (cached). Funds rows use the computed wired figure from #5 instead of their own goal.",
              ],
              [
                "Outputs",
                "Weekly / Monthly / Yearly columns and totals (using the formulas in #4); Target editable in Edit Mode (real YNAB goal write). A recurring goal's due date is rolled forward to its next occurrence for display.",
              ],
            ]}
          />
          <Planned>
            <p>
              Editing scheduled transactions; impact estimates across scheduled
              items; recurring-pattern detection.
            </p>
          </Planned>
        </Feature>

        {/* 11 */}
        <Feature id="f11" num={11} name="Reserves" status="partial">
          <Rows
            rows={[
              [
                "Purpose",
                "Plan how much emergency cushion each part of the budget needs, and see how well it is covered.",
              ],
              [
                "Where it lives",
                <>
                  <Code>reserves/page-client.tsx</Code>,{" "}
                  <Code>emergency-section.tsx</Code>,{" "}
                  <Code>reserves/_lib/plan-list.ts</Code> (
                  <Code>computePlanAllocation</Code>); tables{" "}
                  <Code>reserve_group_weight</Code>,{" "}
                  <Code>reserve_category_config</Code>; router{" "}
                  <Code>router/reserves.ts</Code>. Local planning only — nothing
                  here writes to YNAB.
                </>,
              ],
              [
                "Funding sources (real money)",
                <>
                  YNAB “Reserves” group categories “Emergency” and “Retirement”
                  receive money from (a) any distribution where you assign
                  amounts to them and (b) the 20% Sweep cut (10% each).
                </>,
              ],
              [
                "Retirement",
                "A one-row summary: balance, target, % complete, weekly/monthly/yearly goal amounts.",
              ],
              [
                "Emergency coverage logic",
                <>
                  Each visible category in Credit Card Payments, Bills, Funds,
                  Subscriptions and Spending has a <em>monthly baseline</em>{" "}
                  (editable; starts from its goal) and a reserve target =
                  baseline × <strong>months factor</strong> (default 6, editable
                  in Edit Mode, 1–24). Overall <strong>Coverage</strong> = real
                  Emergency category balance ÷ Σ all targets. Groups and
                  categories each get a %-funded of their own target; a priority
                  waterfall (<Code>computePlanAllocation</Code>) caps each row
                  at whatever of the Emergency balance higher-priority rows have
                  not already claimed.
                </>,
              ],
            ]}
          />
          <Example>
            <p>
              Bills categories sum to a $2,000 monthly baseline, months factor 6
              → target $12,000. Emergency balance $9,000 against total targets
              $24,000 → Coverage 38% (37.5% rounded). Waterfall: pool $10,000;
              group A (target $6,000, set to 100%) takes $6,000; group B (target
              $8,000, set to 62.5% = $5,000) is capped at the $4,000 left → max
              50%, clamped to $4,000.
            </p>
          </Example>
          <Limits
            items={[
              "Hiding a group/category resets its %-funded to 0 and frees its share for siblings.",
              "The reorder hook (useReorderableList) only refreshes on id-set changes — rendering its order directly can show stale values until remount.",
            ]}
          />
        </Feature>

        {/* 12 */}
        <Feature id="f12" num={12} name="Transactions" status="live">
          <Rows
            rows={[
              [
                "Purpose",
                "Searchable table of YNAB transactions unioned with CoinSorter's own logged moves.",
              ],
              [
                "Where it lives",
                <>
                  <Code>transactions/page-client.tsx</Code>,{" "}
                  <Code>transactions-table.tsx</Code>,{" "}
                  <Code>services/ynab-transactions-cache.ts</Code>,{" "}
                  <Code>services/assignment-log.ts</Code>.
                </>,
              ],
              [
                "Rows",
                "Real YNAB transactions (cached) plus assignment entries of kind distribution, direct_distribution, transfer and sweep.",
              ],
              [
                "Controls",
                "Account, category and cleared-status filters; date range; search; hide reconciled; hide assignments; split-transaction detail; Distribute button on eligible Ready to Assign inflows. Home deep-links in with ?category=&from=&to=.",
              ],
              [
                "Cost",
                "Refresh = 3 YNAB calls (transactions, accounts, scheduled transactions).",
              ],
            ]}
          />
          <Limits
            items={[
              "Reflects the last refresh; use the gear menu Refresh for newer data.",
              "Sweep and Transfer rows appear only after they are logged (previews included).",
            ]}
          />
        </Feature>

        {/* 13 */}
        <Feature id="f13" num={13} name="Investments (Schwab)" status="partial">
          <Rows
            rows={[
              [
                "Purpose",
                "Read-only view of brokerage accounts and positions.",
              ],
              [
                "Where it lives",
                <>
                  <Code>packages/schwab-client</Code>,{" "}
                  <Code>services/schwab-tokens.ts</Code>,{" "}
                  <Code>services/schwab-portfolio.ts</Code>,{" "}
                  <Code>router/investments.ts</Code>, route{" "}
                  <Code>/api/schwab/callback</Code>, page{" "}
                  <Code>/investments</Code>.
                </>,
              ],
              [
                "Flow",
                "Connect Schwab (gear menu) → Schwab consent → callback exchanges the code for tokens → Refresh positions → accounts + quotes → cached snapshot. Day P/L per position is recomputed from /quotes (netChange × quantity) because the accounts endpoint's day P/L was confirmed unreliable; falls back to the account figure if quotes fail.",
              ],
              [
                "Display",
                "Portfolio summary, per-account positions table, grouped by asset type (Stocks, ETFs, Mutual Funds, Fixed Income, Options, Cash Equivalents, Indices, Other).",
              ],
              [
                "Config",
                "SCHWAB_CLIENT_ID / SECRET / REDIRECT_URI (redirect must match exactly what is registered in the Schwab portal).",
              ],
            ]}
          />
          <Limits
            items={[
              "Requires Schwab API approval and env vars; without them the page shows a setup state.",
              "Refresh token lasts 7 days from issue — reconnect roughly weekly.",
              "Data is a manual snapshot (no scheduled refresh).",
            ]}
          />
        </Feature>

        {/* 14 */}
        <Feature id="f14" num={14} name="Mortgage" status="live">
          <Rows
            rows={[
              [
                "Purpose",
                "Model the loan, PMI, extra payments and payoff date; assess equity and earlier-payoff goals.",
              ],
              [
                "Where it lives",
                <>
                  <Code>mortgage/_lib/amortization.ts</Code>,{" "}
                  <Code>mortgage-form.tsx</Code>, <Code>payoff-chart.tsx</Code>,{" "}
                  <Code>payoff-summary.tsx</Code>,{" "}
                  <Code>monthly-payment-breakdown.tsx</Code>; settings row{" "}
                  <Code>mortgage_settings</Code> (persisted);{" "}
                  <Code>services/market-rates.ts</Code>.
                </>,
              ],
              [
                "Formulas",
                <>
                  Payment = B·r ÷ (1 − (1+r)<sup>−n</sup>), r = APR ÷ 12, n =
                  remaining years × 12 (r = 0 → B ÷ n). The simulation adds
                  extra monthly principal, stops PMI when balance ÷ original
                  loan amount ≤ the removal LTV %, and is capped at 100 years.
                  Required extra payment for a target payoff = payment(target
                  months) − scheduled payment.
                </>,
              ],
              [
                "Market rates",
                "Home page Mortgage card shows FRED 30-yr fixed and Prime, plus an estimated HELOC rate = Prime + 0.5% (HELOC_MARGIN_PERCENT, an estimate not a quote). Cached in memory 6 h; last good value on failure.",
              ],
            ]}
          />
          <Example>
            <p>
              Defaults: balance $250,000, 6.5% APR, 28 years remaining →
              scheduled P&amp;I ≈ $1,617.54/month. At Prime 7.50% the HELOC
              estimate is 8.00%.
            </p>
          </Example>
          <Limits
            items={[
              "Illustrative defaults (home $310,000, PMI $150, removal at 78% LTV) apply until you edit and save.",
              "Home value is user-entered; it is not pulled from any source.",
            ]}
          />
        </Feature>

        {/* 15 */}
        <Feature id="f15" num={15} name="Exchange" status="live">
          <Rows
            rows={[
              [
                "Purpose",
                "Turn Savings balances into a wishlist board that shows what you can afford now.",
              ],
              [
                "Where it lives",
                <>
                  <Code>services/fund-exchange.ts</Code>,{" "}
                  <Code>services/fund-exchange-math.ts</Code>,{" "}
                  <Code>router/fund-exchange.ts</Code>, <Code>exchange/*</Code>,
                  Android widget{" "}
                  <Code>apps/expo/widgets/ExchangeWidget.tsx</Code> +{" "}
                  <Code>widget-task-handler.ts</Code>.
                </>,
              ],
              [
                "Data model",
                "Groups → Categories → Items (price, priority, dedicated funds), plus Shared Funds. Shared funds are synced from the YNAB “Savings” group: one fund per visible category, name and amount (= category balance) overwritten on each sync; your scope/limit settings are kept; a fund for a removed category is deleted.",
              ],
              [
                "Logic",
                <>
                  Pool per category = dedicated funds + eligible shared funds
                  (applyToAll, or in scope; limited by a fixed $ or % of the
                  fund; otherwise the fund&rsquo;s undedicated remainder). Three
                  independent greedy “skip but keep going” runs against the same
                  pool: Most Expensive, Max Items, Priority. “Pick one”
                  categories allow at most one item.
                </>,
              ],
              [
                "Companion widget",
                "Android ExchangeWidget shows the live board (wired to tRPC and matching /exchange). It is the only widget; the old Paycheck widget is no longer registered.",
              ],
              [
                "Extras",
                "/api/scrape fetches a product URL's metadata for item creation; images cached on device by the widget.",
              ],
            ]}
          />
          <Example>
            <p>
              Pool $500; items A $300, B $250, C $100. Most Expensive order A,
              B, C: A fits (200 left), B skipped (250 &gt; 200), C fits → 2
              items (A, C). Max Items order C, B, A: C (400 left), B (150 left),
              A skipped → 2 items (C, B). Each run starts from the same $500.
            </p>
          </Example>
          <Limits
            items={[
              "Per-item draw bars use the same static pool, so two items can both show drawing the full amount — by design, not a running ledger.",
              "Savings balances only change in Exchange after a YNAB refresh.",
            ]}
          />
        </Feature>

        {/* 16 */}
        <Feature
          id="f16"
          num={16}
          name="Development (non-public) pages"
          status="early"
        >
          <SimpleTable
            head={["Page", "Map says", "Code does"]}
            rows={[
              [
                <Code key="t">/test</Code>,
                "Test page",
                "Engineering scratchpad: a client-only fake-transaction injector, plus two confirm()-gated REAL write buttons (assign $1 to Miscellaneous; set Funds personal goal) that ignore Local Testing by design.",
              ],
              [
                <span key="s">
                  <Code>/planning</Code> (Savings tab)
                </span>,
                "High-yield savings focus",
                "A future-value growth calculator (FV = P(1+r/n)^(nt) + C·((1+r/n)^(nt) − 1)/(r/n), with fees, inflation and a timeline) and an account-types reference (HYSA, MMA, CD, T-bills, CMA, HSA, 529, 401k, IRAs, brokerage, REITs, crypto, margin, options). No HYSA rate data.",
              ],
              [<Code key="g">/guide</Code>, "Documentation", "This page."],
              [
                <span key="d">
                  <Code>/planning</Code> (Debt tab)
                </span>,
                "Compare market rates for any debt or line of credit",
                "Debt list (manual, or linked to a YNAB account or the mortgage), a single-debt payoff focus widget, and a multi-debt planner (avalanche or snowball with an extra monthly budget). Balance grows if the payment is below monthly interest (negative amortisation flag).",
              ],
            ]}
          />
          <Example>
            <p>
              Savings: $1,000 start + $100/month, 5%, compounded monthly for 10
              years → ≈ $17,175 (1,000 × 1.647 + 100 × 155.28). Debt: $5,000 at
              25% APR with an $80 minimum → interest $104.17 &gt; $80, so the
              balance rises to $5,024.17 after month 1 and never pays off.
            </p>
          </Example>
          <Planned>
            <p>HYSA rate tracking; market-rate comparison on Debt.</p>
          </Planned>
        </Feature>

        {/* 17 */}
        <Feature id="f17" num={17} name="Home page" status="live">
          <Rows
            rows={[
              [
                "Purpose",
                "Quick snapshot that expands into moderate detail and links onward.",
              ],
              [
                "Where it lives",
                <>
                  <Code>(app)/page-client.tsx</Code>.
                </>,
              ],
              [
                "Sections",
                "Category groups table (budgeted / activity / balance plus Avg columns from Month History; collapsed to a Totals row until expanded; click-through to Transactions), budget pie chart by group, Accounts, Mortgage snapshot with market rates, Fund Exchange summary, Unreconciled transactions, Scheduled transactions, Ready to Assign with a Distribute shortcut for the latest eligible inflow.",
              ],
              [
                "Data",
                "All cached (categories, transactions, month history, exchange board, mortgage settings, FRED rates).",
              ],
            ]}
          />
        </Feature>

        <Feature id="d1" name="Page layout" status="live">
          <Rows
            rows={[
              [
                "Order on the page",
                <>
                  (1) <strong>Distribution Rules</strong> card: header with{" "}
                  <em>Add Rule</em>, the list of rules (each with its matches
                  nested under it) and, at the bottom of the same card, the{" "}
                  <strong>Distribution Log</strong>. (2){" "}
                  <strong>Unassigned Matches</strong> (only shown when some
                  exist). (3) <strong>Funds Day Transfer</strong>. (4){" "}
                  <strong>Sweep Budgets</strong>.
                </>,
              ],
              [
                "Data rules",
                "All lists read cached data. Category balances, goals and Ready to Assign come from the YNAB category cache, so refresh from the gear menu before splitting money. If the cache is empty the forms say so and cannot be used.",
              ],
              [
                "Real vs. preview",
                "Distribute, Reverse, Manually Trigger (Transfer and Sweep) and the two daily crons all obey the Local Testing switch. With it off they write to the real YNAB budget; the confirmation dialogs say which one applies.",
              ],
              [
                "Edit Mode",
                "Reveals the schedule inputs, multipliers and wire editing in the Transfer and Sweep sections (see Edit menu tab).",
              ],
            ]}
          />
        </Feature>

        <Feature id="d2" name="Rules (add, edit, enable, delete)" status="live">
          <p className="text-sm">
            A rule is a saved description of one recurring paycheck. Code:{" "}
            <Code>add-rule-dialog.tsx</Code>, <Code>rule-form.tsx</Code>,{" "}
            <Code>rule-row.tsx</Code>, <Code>rule-active-toggle.tsx</Code>;
            router <Code>paycheck.rules.*</Code>.
          </p>
          <SimpleTable
            head={["Field", "Meaning", "Limits / default"]}
            rows={[
              [
                "Rule name",
                "Your label. Copied onto each match as a snapshot.",
                "1–256 chars",
              ],
              [
                "YNAB payee name",
                "Whole-name, case-insensitive match. * matches any text, so 'Acme Corp Payroll*' also matches 'Acme Corp Payroll ref#4471'.",
                "1–256 chars. Exact names use one payee lookup; names with * scan every transaction in the lookback window.",
              ],
              [
                "Memo",
                "Blank = the transaction's memo must be blank (the default: nobody has annotated it yet). * = memo must be non-blank. Other text = wildcard match on the memo.",
                "Up to 256 chars",
              ],
              [
                "Days of Month",
                "Comma-separated days the paycheck is expected, for example 1, 16.",
                "Entries that are not numbers are dropped; the schema needs at least one day 1–31",
              ],
              [
                "Tolerance (± days)",
                "How far from an expected day still counts.",
                "0–15; no wrap across month ends",
              ],
              [
                "Look back",
                "How far back each check searches (amount + days / weeks / months, months = 30 days).",
                "1–3650; default 45 days",
              ],
              [
                "Enabled",
                "Disabled rules are skipped by every check. Toggling saves immediately.",
                "Default on",
              ],
            ]}
          />
          <Rows
            rows={[
              [
                "Row summary",
                "Payee — memo (blank / not blank / matches '…') — days ± tolerance — looks back N unit.",
              ],
              [
                "Row buttons",
                <>
                  <strong>Template</strong> (opens the template editor, see
                  Templates), <strong>Edit</strong> (the same fields inline in a
                  horizontal form, Save / Cancel, with the Enabled toggle
                  alongside), <strong>Delete</strong> (browser confirm; always
                  succeeds).
                </>,
              ],
              [
                "Deleting a rule",
                "Rules are configuration, not history. Its matches survive with their name and payee snapshots and move to Unassigned Matches; nothing cascades and nothing blocks.",
              ],
              [
                "Running a check",
                <>
                  There is no per-rule Check Now button on this page (the{" "}
                  <Code>paycheck.checkRule</Code> endpoint exists but nothing
                  calls it). Detection runs from the gear menu{" "}
                  <em>Check Rules</em>, the on-load check or the daily cron. New
                  matches then appear under their rule.
                </>,
              ],
            ]}
          />
        </Feature>

        <Feature id="d3" name="Matches" status="live">
          <Rows
            rows={[
              [
                "What a match is",
                "One real YNAB inflow that satisfied a rule. YNAB's transaction id is unique, so the same transaction can never match twice.",
              ],
              [
                "What the row shows",
                "Amount, payee snapshot, transaction date, status, 'rule deleted (was …)' for orphans, and the processed memo once distributed. Newest 50 matches overall.",
              ],
              [
                "Statuses",
                <>
                  <Code>matched</Code> (waiting; only this status shows the
                  Distribute button), <Code>previewed</Code> (distributed while
                  Local Testing was on), <Code>distributed</Code> (real
                  distribution succeeded), <Code>error</Code> (a real
                  distribution stopped part-way). <Code>distributing</Code>{" "}
                  exists in the schema but is never set.
                </>,
              ],
              [
                "Buttons",
                <>
                  <strong>Distribute</strong> opens the distribute form in a
                  dialog (the same form also exists as the page{" "}
                  <Code>/distribution/[matchId]</Code>, which returns to
                  /distribution when it finishes). <strong>Delete</strong>{" "}
                  removes a match after a confirm.
                </>,
              ],
              [
                "Delete is blocked",
                "If the match has any distribution history the delete fails with 'Can't delete a match that already has distribution history.' That history is the proof money moved.",
              ],
              [
                "Auto-hide",
                "A still-'matched' match disappears from the list if its transaction later gets a memo that no longer satisfies the rule (judged from the cached transactions, so refresh first).",
              ],
            ]}
          />
        </Feature>

        <Feature id="d4" name="The distribute form" status="live">
          <p className="text-sm">
            Used for a rule match (<Code>distribute-form.tsx</Code>). The Home
            page's Ready to Assign form has the same layout (see Direct
            distribution).
          </p>
          <Rows
            rows={[
              [
                "Header stats",
                <>
                  <strong>Amount to Distribute</strong> (the match amount),{" "}
                  <strong>Assigned</strong> (sum of what you typed, hidden
                  categories counted as $0) and <strong>Still Available</strong>{" "}
                  (red when negative, green at exactly $0).
                </>,
              ],
              [
                "Top buttons",
                <>
                  <strong>Show All</strong> (un-hide every card and field),{" "}
                  <strong>Hide Unassigned</strong> (hide every category left at
                  $0, and any group where all are hidden),{" "}
                  <strong>Weekly Goals</strong>,{" "}
                  <strong>Bi-Weekly Goals</strong>,{" "}
                  <strong>Monthly Goals</strong>,{" "}
                  <strong>Remaining Goal</strong>, <strong>Quick</strong>,{" "}
                  <strong>Reset</strong>, <strong>Distribute</strong>.
                </>,
              ],
              [
                "Goal buttons",
                <>
                  They <em>replace</em> every amount in the form (they do not
                  add). Weekly / Bi-Weekly / Monthly fill each category with its
                  amortised goal for that period (bi-weekly = weekly × 2),
                  skipping categories already fully funded this cycle and
                  anything in a hidden card. Remaining Goal fills{" "}
                  <Code>goal target − balance</Code> (never below 0). Funds
                  categories use the computed goal (wired Spending goals ×
                  Overage Multiplier), not their own YNAB goal.
                </>,
              ],
              [
                "Quick",
                <>
                  <strong>Scale %</strong> multiplies every visible amount (100
                  = no change). <strong>Split $</strong> adds an even share of a
                  dollar total to every visible amount, in whole cents, with the
                  leftover cents going to the first categories so the shares add
                  up exactly. Each group card also has its own ⚡ with the same
                  two actions limited to that group.
                </>,
              ],
              [
                "Reset",
                "Clears every amount to blank. It does not reload the rule's template (the template is loaded once, when the form first opens).",
              ],
              [
                "Group cards",
                "One card per YNAB category group (YNAB-hidden groups and 'Internal Master Category' are left out). Each card has its own Weekly / Bi-Weekly / Monthly / Remaining Goal fill, ⚡, and a hide control; each category has a $ input, its goal line and a hide control. Within a card, goals with a due date come first (soonest first), then goals by amount (largest first), then categories without goals alphabetically.",
              ],
              [
                "Distribute button",
                "Enabled only when at least one category has a non-zero amount and Still Available is not negative. A confirmation dialog lists each category and the total, and says whether the write is real or Local Testing only.",
              ],
            ]}
          />
          <Example>
            <p>
              A $2,150.00 match. You enter Bills $900, Credit Cards $400, Funds
              $600 and Reserves $100 → Assigned $2,000, Still Available $150.00.
              You may distribute: partial distributions are allowed, and the
              submission total is the $2,000 you actually assigned. If you try
              $2,200, Still Available is −$50 and the button stays disabled.
            </p>
          </Example>
          <Limits
            items={[
              "Partial distribution still marks the whole match 'distributed' and removes its Distribute button; the leftover is not tracked against the match. Reversing the log entry returns the match to 'matched'.",
              "Nothing stops the same income being distributed once through its rule match and again through the Ready to Assign (direct) path; they are separate records keyed to the same transaction id in different tables.",
              "Hiding a category or card removes its amount from the submission (counts as $0) without clearing what you typed.",
            ]}
          />
        </Feature>

        <Feature id="d5" name="Templates" status="live">
          <Rows
            rows={[
              [
                "Where",
                <>
                  Rule row → <strong>Template</strong> button. Same category
                  grid and goal / Quick buttons as the distribute form, but with
                  a single <strong>Total</strong> stat and a Save button. Code:{" "}
                  <Code>rule-template-form.tsx</Code>; router{" "}
                  <Code>paycheck.rules.setTemplate</Code>.
                </>,
              ],
              [
                "What is saved",
                "Every non-zero category amount (with its group id and name snapshot) plus the set of hidden groups and hidden categories. Save Template replaces the whole saved template. 'Saved.' appears on success.",
              ],
              [
                "How it is used",
                "When the distribute form first opens for a match of that rule, the amounts and hidden sets start from the template. After that, edits in the form never change the template; only Save Template does. It is never applied automatically.",
              ],
              [
                "Rule deleted?",
                "Matches of a deleted rule open with an empty form (no template to read).",
              ],
            ]}
          />
          <Limits
            items={[
              "A template stores dollar amounts, not percentages, so it does not scale if a paycheck changes (use Quick → Scale after loading).",
              "A saved category that no longer exists in YNAB is simply not shown in the grid.",
            ]}
          />
        </Feature>

        <Feature
          id="d6"
          name="Direct distribution (Ready to Assign)"
          status="live"
        >
          <Rows
            rows={[
              [
                "Purpose",
                "Split an inflow that was never matched by a rule. Offered on the Transactions page (one button per eligible row) and on Home (next to Ready to Assign, for the latest eligible inflow).",
              ],
              [
                "Eligible transaction",
                <>
                  Category 'Inflow: Ready to Assign', amount &gt; 0, and a blank
                  memo (<Code>isDistributableInflow</Code>).
                </>,
              ],
              [
                "First click",
                "Creates a direct_distribution row (idempotent per transaction id; needs YNAB_BUDGET_ID set), then opens the form. Once previewed or applied, the button shows status instead.",
              ],
              [
                "Form",
                <>
                  Same buttons and grid as the distribute form, but the running
                  balance is measured against the{" "}
                  <strong>current Ready to Assign total</strong>, not the single
                  transaction's amount. Distribute is disabled when you assign
                  more than Ready to Assign.
                </>,
              ],
              [
                "Records",
                "A single table pair (direct_distribution + direct_distribution_split). Its log total is the sum of what you actually assigned. Reversing it does not re-open the transaction: direct distributions are one-shot.",
              ],
            ]}
          />
        </Feature>

        <Feature id="d7" name="Distribution Log" status="live">
          <Rows
            rows={[
              [
                "What it lists",
                "Rule-based and direct distributions merged, newest first (up to 100 of each).",
              ],
              [
                "An entry",
                "Title (rule name snapshot, or 'Ready to Assign'), timestamp, total, coloured status, and its splits grouped by YNAB category group (groups and categories alphabetical). Each split shows balance before, amount and balance after; each group has a subtotal. Older entries without balance columns show blanks.",
              ],
              [
                "Status labels",
                "Previewed (simulated, amber), Applying…, Applied (green), Failed (red), Reversed (grey), Reverse failed (red).",
              ],
              [
                "Buttons by status",
                <>
                  <strong>previewed</strong>: <em>Reverse &amp; Delete</em>{" "}
                  (local undo, then the entry is deleted).{" "}
                  <strong>applied / failed / applying</strong>: <em>Reverse</em>{" "}
                  (real opposite writes for splits that actually applied; the
                  entry stays as history). <strong>reversed</strong>:{" "}
                  <em>Delete</em> (testing shortcut).{" "}
                  <strong>reverse_failed</strong>: no buttons; the failure
                  reason is shown.
                </>,
              ],
              [
                "Effect on the match",
                "Reversing or deleting a rule-based entry sets its match back to 'matched' and clears the processed memo, so it can be redone.",
              ],
            ]}
          />
        </Feature>

        <Feature id="d8" name="Funds Day Transfer section" status="live">
          <p className="text-sm">
            Engine and formulas are described in feature 6 (Features tab). This
            is how the section behaves on the page.
          </p>
          <Rows
            rows={[
              [
                "Header",
                "Enabled switch (the rule's active flag) and Manually Trigger.",
              ],
              [
                "Wiring diagram",
                "Funds categories on the left, Spending on the right, with a line for each wire (one Spending category feeds from at most one Funds category; a Funds category can feed many). A Weekly / Bi-Weekly / Monthly toggle changes the goal amounts shown. Wires are added and removed in Edit Mode; Funds nodes show the computed goal (sum of wired Spending goals × Funds Multiplier).",
              ],
              [
                "Next run",
                "Outside Edit Mode: cadence, next date and the total that would move right now. In Edit Mode: Frequency (weekly / monthly) and Day of week or Day of month inputs (1–31).",
              ],
              [
                "Two multipliers",
                <>
                  <strong>Funds Multiplier</strong> (left header) is the Overage
                  Multiplier shared with the Budget page.{" "}
                  <strong>Spending Multiplier</strong> (right header) is this
                  rule's scalar ÷ 100. They are different numbers. Spending-side
                  figures show a '(scaled)' amount when the multiplier is not 1.
                </>,
              ],
              [
                "Manually Trigger",
                "Opens a confirmation dialog with every line item (Funds → Spending, amount) and the total, plus the real-or-local warning. Confirming logs the transfer. The history list below shows each run with Reverse.",
              ],
              [
                "Default rule",
                "If no rule exists the page creates one automatically: 'Funds Day', weekly, Friday, scalar 100%. The page edits only the first rule; the cron runs every active rule.",
              ],
            ]}
          />
          <Tip>
            <p>
              The Funds Multiplier must stay at least{" "}
              <strong>0.10 above</strong> the Spending Multiplier. The page caps
              the Spending Multiplier at Funds − 0.10 and floors the Funds
              Multiplier at Spending + 0.10 when you commit a value. So the
              map's 15% buffer with a 10% transfer (a 0.05 gap, leaving 5% in
              the fund) cannot be entered: with Funds 1.15 the Spending
              Multiplier tops out at 1.05. A 10% transfer needs Funds 1.20 or
              more, and the amount left behind is then at least 10 points of the
              goal. The server does not enforce this (scalar 0–1000), only the
              page does.
            </p>
          </Tip>
          <Example>
            <p>
              Funds Multiplier 1.20, Spending Multiplier 1.10, Groceries goal
              $100/week: Food's goal reads $120/week-equivalent, Friday's
              transfer moves $110.00 into Groceries, and $10 per week (10
              points) stays in the fund.
            </p>
          </Example>
        </Feature>

        <Feature id="d9" name="Sweep Budgets section" status="live">
          <p className="text-sm">
            Engine and formulas are in feature 7. Page behaviour:
          </p>
          <Rows
            rows={[
              [
                "Header",
                "Enabled switch (master toggle) and Manually Trigger, which is disabled when Sweep is disabled or nothing would move.",
              ],
              [
                "Wiring diagram",
                "Spending categories wired to Savings categories, with a red Reserves node under the Savings column that every wired Savings category connects to. Each Spending node shows what it would sweep right now ($0.00 when not wired, not sweep-enabled, or at or below its goal). Each Savings node shows 'swept (to Savings | to Reserves)'. The Reserves node shows the total and the Emergency / Retirement amounts.",
              ],
              [
                "Who is included",
                "A Spending category must have its Sweep checkbox ticked on the Budget page and a Savings wire here. Wires are edited in Edit Mode.",
              ],
              [
                "Next run",
                "Frequency weekly / biweekly / monthly with day inputs, in Edit Mode. The readout shows cadence, next date and the current total. Biweekly is display only; the cron never runs it.",
              ],
              [
                "Confirmation",
                "The Manually Trigger dialog shows the server's own preview of the split, including the 20% Reserves cut, so it matches what is logged.",
              ],
              [
                "History",
                "Latest 20 sweeps, each with its Savings and Reserves legs and a Reverse button.",
              ],
            ]}
          />
          <Limits
            items={[
              "If the Reserves group's Emergency or Retirement category is missing from the cached categories, the preview fails and the sweep cannot be logged until you refresh or fix the names.",
              "The target group is 'Spending' (the setting exists but the page treats Spending as fixed).",
            ]}
          />
        </Feature>

        <Feature id="d10" name="Statuses & side effects" status="live">
          <SimpleTable
            head={["Status", "Meaning", "YNAB changed?", "Can reverse?"]}
            rows={[
              [
                "previewed",
                "Local Testing was on; recorded only, and the cached numbers are overlaid with the change",
                "No",
                "Yes (local)",
              ],
              [
                "applying",
                "Written to the DB before real writes begin, so a crash is visible",
                "Possibly part",
                "Yes",
              ],
              [
                "applied",
                "Every real write succeeded",
                "Yes",
                "Yes (real opposite writes)",
              ],
              [
                "failed",
                "Stopped partway; each split shows whether it applied",
                "Part",
                "Yes (applied splits only)",
              ],
              ["reversed", "Fully undone", "Undone", "No"],
              [
                "reverse_failed",
                "The undo itself stopped partway; budget may be out of sync",
                "Part",
                "No (fix by hand in YNAB)",
              ],
            ]}
          />
          <Rows
            rows={[
              [
                "Order of operations (distribute)",
                "Validate the match → get the current YNAB month → insert history and split rows → one PATCH per split in order (read-modify-write of the absolute budgeted amount) → mark each split applied → set history and match status. The first failure stops the loop.",
              ],
              [
                "Which month",
                "The YNAB month is recorded on the row, so a later Reverse changes that same month even if it is a new month by then.",
              ],
              [
                "After a real write",
                "The cached category numbers are not patched, so Assigned / Balance / Ready to Assign on screen stay old until the next refresh. With Local Testing on, previewed entries are overlaid immediately and disappear when reversed or when Local Testing is turned off.",
              ],
              [
                "Rate limit",
                "Writes count toward the 200 / hour YNAB limit. A distribution of N categories uses about 2N + 1 calls (the month, then a read and a write per split), and Reverse costs the same again.",
              ],
            ]}
          />
        </Feature>
      </TopicLayout>
    </GuideSection>
  );
}

export function ArchitectureTab() {
  return (
    <GuideSection
      id="architecture"
      title="Architecture"
      subtitle="Stack, external services, auth/token handling and where data lives."
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className={`${card} flex flex-col gap-3`}>
          <h3 className="font-semibold">Stack &amp; layout</h3>
          <Rows
            rows={[
              [
                "Monorepo",
                <>
                  Turborepo + pnpm workspaces (<Code>create-t3-turbo</Code>{" "}
                  base). Node pinned in <Code>.nvmrc</Code>.
                </>,
              ],
              [
                "apps/web",
                "Next.js (App Router) + React 19 + Tailwind, deployed on Vercel (Hobby plan). Server pieces: tRPC route /api/trpc, cron routes, Schwab OAuth callback, a URL scraper (/api/scrape, used by Exchange to pull item info).",
              ],
              [
                "apps/expo",
                "Expo / React Native Android app (minSdk 29) with NativeWind. Tabs: Home, Transactions, Distribution, Schedule, Reserves, Budget, Exchange. Home-screen widgets via react-native-android-widget.",
              ],
              [
                "packages/api",
                <>
                  tRPC routers (<Code>router/*.ts</Code>) + the real logic in{" "}
                  <Code>services/*.ts</Code> and <Code>lib/*.ts</Code>. Root
                  router: <Code>root.ts</Code>.
                </>,
              ],
              [
                "packages/db",
                "Drizzle ORM schema (schema/*.ts) + Neon HTTP client. No transactions (neon-http), so multi-step writes are sequential.",
              ],
              [
                "packages/ynab-client",
                "Hand-written fetch wrapper for YNAB v1 (base https://api.ynab.com/v1; uses /plans/… — YNAB renamed budget → plan). Read-only unless allowWrites: true.",
              ],
              [
                "packages/schwab-client",
                "Schwab Trader + Market Data API client and OAuth helpers.",
              ],
              [
                "packages/validators, ui, tooling",
                "Shared zod schemas, shadcn-style UI primitives, shared eslint/tailwind/ts config.",
              ],
            ]}
          />
        </div>
        <div className={`${card} flex flex-col gap-3`}>
          <h3 className="font-semibold">External services</h3>
          <SimpleTable
            head={["Service", "Used for", "Auth"]}
            rows={[
              [
                "YNAB API",
                "Categories, month, transactions, accounts, scheduled transactions, payees; PATCH budgeted amounts and goal targets",
                <>
                  Personal Access Token in <Code>YNAB_PAT</Code>
                </>,
              ],
              [
                "Neon Postgres",
                "All app state and every cache",
                <Code key="d">DATABASE_URL</Code>,
              ],
              [
                "Schwab API",
                "Investments accounts, positions, quotes",
                "OAuth 2 (tokens in DB)",
              ],
              [
                "FRED (St. Louis Fed)",
                "30-yr mortgage rate (MORTGAGE30US) and Prime (DPRIME) for the Home Mortgage card",
                "None (keyless CSV)",
              ],
              [
                "Vercel Cron",
                "Two daily jobs (below)",
                <>
                  <Code>CRON_SECRET</Code> bearer header
                </>,
              ],
              ["Plaid", "Not used anywhere in the code", "—"],
            ]}
          />
        </div>
        <div className={`${card} flex flex-col gap-3`}>
          <h3 className="font-semibold">Auth &amp; tokens</h3>
          <ul className="ml-5 list-disc space-y-1.5 text-sm">
            <li>
              <strong>No user accounts.</strong> Single-user app. Every tRPC
              procedure is a <Code>publicProcedure</Code>; protection is purely
              the optional site password below.
            </li>
            <li>
              <strong>Site password (optional):</strong> if{" "}
              <Code>SITE_PASSWORD</Code> is set, <Code>src/proxy.ts</Code>{" "}
              requires a cookie <Code>coinsorter_site_auth</Code> (an HMAC of a
              fixed message keyed by the password, compared with{" "}
              <Code>timingSafeEqual</Code>). Changing the password invalidates
              all cookies. API paths get 401; pages redirect to /login. Exempt:
              /login, /api/site-auth, /api/cron/*, /api/schwab/callback. Unset =
              site is fully open.
            </li>
            <li>
              <strong>YNAB:</strong> PAT only, server-side env var; never sent
              to the browser. <Code>YNAB_BUDGET_ID</Code> pins the plan
              (otherwise the first plan the API lists is used, with a warning
              when there are several).
            </li>
            <li>
              <strong>Schwab:</strong> access token (~30 min) and refresh token
              (fixed 7-day lifetime) stored in the <Code>schwab_tokens</Code>{" "}
              table. <Code>getValidAccessToken()</Code> refreshes 60 s before
              expiry and persists the rotated refresh token. A dead refresh
              token raises <Code>SchwabReauthRequiredError</Code> → the UI shows
              Reconnect. Expect to reconnect about weekly.
            </li>
            <li>
              <strong>Cron routes:</strong> if <Code>CRON_SECRET</Code> is set,
              requests need <Code>Authorization: Bearer …</Code>; if it is unset
              the routes are open.
            </li>
            <li>
              <strong>Expo app:</strong> talks to the deployed /api/trpc via{" "}
              <Code>EXPO_PUBLIC_API_URL</Code>; has a dev-only cookie bypass for
              the site password.
            </li>
          </ul>
        </div>
        <div className={`${card} flex flex-col gap-3`}>
          <h3 className="font-semibold">Where data is stored</h3>
          <ul className="ml-5 list-disc space-y-1.5 text-sm">
            <li>
              <strong>YNAB snapshots (cache-only reads):</strong>{" "}
              <Code>ynab_category_cache</Code> (groups, categories, goals, Ready
              to Assign), <Code>ynab_transaction_cache</Code> (transactions +
              accounts + scheduled transactions),{" "}
              <Code>ynab_category_month_history_cache</Code>,{" "}
              <Code>schwab_portfolio_cache</Code>. Pages never call YNAB on load
              — they read these rows.
            </li>
            <li>
              <strong>Config (freely deletable):</strong>{" "}
              <Code>paycheck_rule</Code>, <Code>transfer_rule</Code>,{" "}
              <Code>sweep_settings</Code>, <Code>savings_sweep_rule</Code>,{" "}
              <Code>reservoir_rule</Code> (Funds⇄Spending wires),{" "}
              <Code>check_settings</Code>, <Code>app_settings</Code>,{" "}
              <Code>mortgage_settings</Code>, <Code>debt</Code>,{" "}
              <Code>reserve_group_weight</Code>,{" "}
              <Code>reserve_category_config</Code>,{" "}
              <Code>schedule_hidden_category</Code>, fund_* tables.
            </li>
            <li>
              <strong>History (never cascades from config):</strong>{" "}
              <Code>paycheck_rule_match</Code>,{" "}
              <Code>distribution_history/_split</Code>,{" "}
              <Code>direct_distribution/_split</Code>,{" "}
              <Code>transfer_history</Code>, <Code>sweep_history</Code>. Rules
              link to history with a nullable FK + name snapshot, so deleting a
              rule never blocks or erases history; a distributed match cannot be
              deleted.
            </li>
            <li>
              <strong>Rate-limit log:</strong> <Code>ynab_api_call_log</Code>{" "}
              (one row per YNAB call, tagged manual / automatic /
              opportunistic).
            </li>
            <li>
              <strong>Browser only:</strong> Edit Mode flag (localStorage key{" "}
              <Code>coinsorter:edit-mode</Code>), theme, and the Budget
              page&rsquo;s unsaved &ldquo;what-if&rdquo; target adjustments
              (in-memory only, lost on reload).
            </li>
          </ul>
        </div>
        <div className={`${card} flex flex-col gap-3 lg:col-span-2`}>
          <h3 className="font-semibold">Timing &amp; rate limiting</h3>
          <SimpleTable
            head={["What", "When", "Starts from", "Notes"]}
            rows={[
              [
                <Code key="1">/api/cron/check-paychecks</Code>,
                "13:00 UTC daily (apps/web/vercel.json)",
                "Vercel Cron",
                "Only runs if check_settings.automaticEnabled (default OFF). Calls runPaycheckCheck({triggeredBy:'automatic'}).",
              ],
              [
                <Code key="2">/api/cron/run-scheduled-money-moves</Code>,
                "14:00 UTC daily",
                "Vercel Cron",
                "Runs Sweep, then Funds Day Transfer rules, sequentially. Each engine's own Enabled flag plus its cadence/day decides whether anything happens. Hobby plan = timing within the hour is imprecise.",
              ],
              [
                "Opportunistic paycheck check",
                "On each app load, if lastAutomaticCheckAt + frequencyMinutes has passed",
                "paycheck.checkIfDue (called from the gear menu, which is on every page)",
                "Frequency choices in UI: 15 min / hourly / 6 h / daily (API allows 15–43200 min). Needs automaticEnabled.",
              ],
              [
                "Opportunistic YNAB cache refresh",
                "At most once per rolling hour, on app load",
                "ynab.refreshIfDue → refreshYnabCacheIfDue",
                "Refreshes categories (2 calls) + transactions (3 calls). Gated by app_settings.ynabAutoRefreshEnabled (default ON). Does not include Month History.",
              ],
              [
                "Rate limit guard",
                "Before every check/auto-refresh",
                "getRollingHourUsage()",
                "YNAB allows 200 calls/hour. Checks and auto-refresh abort at 180 calls in the last hour. The gear menu shows the live count.",
              ],
            ]}
          />
          <p className="text-muted-foreground text-xs">
            Cron day-matching uses the server clock (UTC on Vercel). At 14:00
            UTC the date is the same as the morning in US time zones, so
            &ldquo;Tuesday&rdquo; means Tuesday for a US user.
          </p>
        </div>
      </div>
      <div className={`${card} flex flex-col gap-3`}>
        <h3 className="font-semibold">Environment variables</h3>
        <SimpleTable
          head={["Variable", "Required", "Purpose"]}
          rows={[
            [
              <Code key="a">DATABASE_URL</Code>,
              "Yes",
              "Neon connection string",
            ],
            [
              <Code key="b">YNAB_PAT</Code>,
              "Yes",
              "YNAB Personal Access Token",
            ],
            [
              <Code key="c">YNAB_BUDGET_ID</Code>,
              "Recommended",
              "Pins the YNAB plan (an archived plan also exists on the token)",
            ],
            [
              <Code key="d">CRON_SECRET</Code>,
              "Recommended",
              "Authenticates cron-triggered requests",
            ],
            [
              <Code key="e">SITE_PASSWORD</Code>,
              "No",
              "Enables the site-wide login gate",
            ],
            [
              <Code key="f">SCHWAB_CLIENT_ID / SECRET / REDIRECT_URI</Code>,
              "For Investments",
              "All three needed for OAuth; the page shows a setup state without them",
            ],
            [
              <Code key="g">EXPO_PUBLIC_API_URL</Code>,
              "For Expo",
              "Points the mobile app at the web API",
            ],
          ]}
        />
      </div>
    </GuideSection>
  );
}

export function ReferenceTab({
  active,
  onSelect,
}: {
  active: string;
  onSelect: (id: string) => void;
}) {
  return (
    <GuideSection id="reference" title="Reference" subtitle="Lookup tables.">
      <TopicLayout
        topics={REFERENCE_TOPICS}
        active={active}
        onSelect={onSelect}
        label="Reference topics"
      >
        <Feature id="r1" name="Page & route index">
          <SimpleTable
            head={["Route", "Nav location", "What it is"]}
            rows={[
              ["/", "Logo (top-left)", "Home snapshot (#17)"],
              [
                "/transactions",
                "Main nav",
                "Transactions + assignment log (#12)",
              ],
              [
                "/distribution",
                "Main nav",
                "Paycheck rules, matches, Distribution Log, Funds Day Transfer, Sweep Budgets (#2, 3, 6, 7, 9)",
              ],
              ["/distribution/[matchId]", "—", "Distribute one match"],
              ["/schedule", "Main nav", "Goal-based schedule (#10)"],
              [
                "/reserves",
                "Main nav",
                "Retirement + Emergency planning (#11)",
              ],
              [
                "/budget",
                "Main nav",
                "Spending Budget targets, Overage Multiplier, Funds⇄Spending wiring, Sweep checkboxes (#5)",
              ],
              ["/investments", "Main nav", "Schwab portfolio (#13)"],
              ["/mortgage", "Main nav", "Mortgage payoff model (#14)"],
              [
                "/exchange (+ /exchange/add, /exchange/item/[id])",
                "Main nav",
                "Wishlist board (#15)",
              ],
              [
                "/planning",
                "Development menu",
                "Savings tab (growth calculator + account types) and Debt tab (payoff planner). /savings and /debt redirect here",
              ],
              ["/test", "Development menu", "Engineering scratchpad"],
              ["/guide", "Development menu", "This page"],
              ["/special-finances", "— (redirect)", "Redirects to /schedule"],
              [
                "/login",
                "— (no nav)",
                "Site-password form; only reachable page when locked",
              ],
              ["Gear icon", "Top-right", "Settings menu (see Edit menu)"],
            ]}
          />
          <div className={`${card} flex flex-col gap-2`}>
            <h3 className="font-semibold">API routes</h3>
            <ul className="ml-5 list-disc space-y-1 text-sm">
              <li>
                <Code>/api/trpc/[trpc]</Code> — all app data and actions
                (routers: ynab, paycheck, distribution, reservoir, savingsSweep,
                schedule, transfer, reserves, fundExchange, investments,
                mortgage, debt, appSettings).
              </li>
              <li>
                <Code>/api/cron/check-paychecks</Code>,{" "}
                <Code>/api/cron/run-scheduled-money-moves</Code> — Vercel Cron.
              </li>
              <li>
                <Code>/api/schwab/callback</Code> — OAuth redirect target.
              </li>
              <li>
                <Code>/api/scrape</Code> — fetches a URL and extracts item
                metadata for Exchange.
              </li>
              <li>
                <Code>/api/site-auth</Code> — verifies the site password and
                sets the cookie.
              </li>
            </ul>
            <h3 className="mt-2 font-semibold">Expo app</h3>
            <p className="text-sm">
              Tabs: Home, Transactions, Distribution, Schedule, Reserves,
              Budget, Exchange (no Investments, Mortgage, Debt, Savings, Guide).
              One Android widget: ExchangeWidget (live). Needs a Dev Client /
              EAS build, not Expo Go.
            </p>
          </div>
        </Feature>
        <Feature id="r2" name="Glossary">
          <div className={`${card}`}>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm md:grid-cols-2">
              {(
                [
                  [
                    "Milliunit",
                    "YNAB's money unit: 1000 = $1.00. All stored amounts are milliunits.",
                  ],
                  [
                    "Plan / budget",
                    "YNAB's API now says 'plan'; the UI and env var still say 'budget'.",
                  ],
                  [
                    "Ready to Assign (RTA)",
                    "YNAB's unassigned money (to_be_budgeted). Distributions draw from it.",
                  ],
                  [
                    "Assign / budgeted",
                    "Putting money into a category. The app changes a category's budgeted amount.",
                  ],
                  [
                    "Paycheck rule / match",
                    "A saved detection pattern, and one real transaction it found.",
                  ],
                  [
                    "Distribution",
                    "Splitting an income amount across categories (rule-based or direct).",
                  ],
                  [
                    "Direct distribution",
                    "A Distribution started from a Ready to Assign inflow, without a rule.",
                  ],
                  [
                    "Split",
                    "One category's slice of a distribution, transfer or sweep.",
                  ],
                  [
                    "Funds",
                    "YNAB group of buffer categories that feed Spending categories.",
                  ],
                  [
                    "Wire",
                    "A saved link: Spending category → Funds category (reservoir_rule) or → Savings category (savings_sweep_rule).",
                  ],
                  [
                    "Scalar / scalarPercent",
                    "A Funds Day Transfer rule's multiplier on the goal amount (100 = exactly the goal; 110 = 10% over).",
                  ],
                  [
                    "Overage Multiplier",
                    "Budget-page factor applied to the sum of wired Spending goals to set a Funds goal (1.15 = 15% buffer). Default 1.0.",
                  ],
                  [
                    "Overage",
                    "The extra a multiplier/scalar adds above the exact goal.",
                  ],
                  [
                    "Funds day",
                    "A day a Funds Day Transfer rule runs (Funds → Spending).",
                  ],
                  [
                    "Sweep day",
                    "The day Sweep Budgets runs (excess Spending → Reserves + Savings).",
                  ],
                  [
                    "Excess",
                    "Spending balance minus its goal target (never negative).",
                  ],
                  [
                    "Reserves",
                    "YNAB group with Emergency and Retirement categories; also the Reserves page's planning.",
                  ],
                  [
                    "Months factor",
                    "Emergency 'X-Month Target' multiplier on monthly baselines (default 6).",
                  ],
                  ["Coverage", "Emergency balance ÷ total emergency targets."],
                  [
                    "Exchange",
                    "Wishlist board powered by Savings balances (shared funds).",
                  ],
                  [
                    "Shared fund",
                    "An Exchange fund mirrored from a YNAB Savings category.",
                  ],
                  [
                    "Purchasing power",
                    "How many/which items a pool affords under Most Expensive, Max Items or Priority.",
                  ],
                  [
                    "Local Testing",
                    "Firewall that turns real YNAB writes into local previews.",
                  ],
                  [
                    "Previewed / applied / reversed",
                    "Log statuses: simulated / really written / undone.",
                  ],
                  [
                    "Edit Mode",
                    "Browser-local switch that reveals editing controls.",
                  ],
                  [
                    "Opportunistic",
                    "Runs on app load only if due (vs. cron or manual).",
                  ],
                  [
                    "Cache-first",
                    "Pages read DB snapshots; only explicit refreshes call YNAB/Schwab.",
                  ],
                  [
                    "Goal types",
                    "TB target balance, TBD target by date, MF monthly funding, NEED plan your spending, DEBT debt payment.",
                  ],
                ] as [string, string][]
              ).map(([term, def]) => (
                <div key={term}>
                  <dt className="font-semibold">{term}</dt>
                  <dd className="text-muted-foreground">{def}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Feature>
      </TopicLayout>
    </GuideSection>
  );
}
