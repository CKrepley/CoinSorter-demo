"use client";

import type { Topic } from "./_layout";
import type { Status } from "./_ui";
import { TopicLayout } from "./_layout";
import {
  Feature,
  GuideSection,
  Limits,
  Rows,
  SimpleTable,
  StatusBadge,
} from "./_ui";

export const DISCOVERY_TOPICS: Topic[] = [
  { id: "g1", label: "Purpose & problem", icon: "flag" },
  { id: "g2", label: "Users & scope", icon: "layers" },
  { id: "g3", label: "Goals & success criteria", icon: "target" },
  { id: "g4", label: "Constraints & decisions", icon: "shield" },
  { id: "g5", label: "Open questions & ideas", icon: "help" },
];

export const PLAN_TOPICS: Topic[] = [
  { id: "pl1", label: "Roadmap", icon: "compass" },
  { id: "pl2", label: "Delivery status", icon: "chart" },
  { id: "pl3", label: "Backlog & next steps", icon: "list" },
  { id: "pl4", label: "Risks & known gaps", icon: "shield" },
];

export function DiscoveryTab({
  active,
  onSelect,
}: {
  active: string;
  onSelect: (id: string) => void;
}) {
  return (
    <GuideSection
      id="discovery"
      title="Discovery"
      subtitle="Why CoinSorter exists, who it is for, what it must achieve and the boundaries it was built within."
    >
      <TopicLayout
        topics={DISCOVERY_TOPICS}
        active={active}
        onSelect={onSelect}
        label="Discovery topics"
      >
        <Feature id="g1" name="Purpose & problem">
          <Rows
            rows={[
              [
                "Problem",
                "Running a zero-based YNAB budget means repeating the same chores every pay period: divide the paycheck across dozens of categories, top up spending categories, and move leftovers into savings. It is slow, easy to get wrong, and easy to forget.",
              ],
              [
                "Purpose",
                "A personal automation layer on top of YNAB that notices income, helps split it by the targets already set in YNAB, tops up spending money on a schedule, and sweeps leftovers into savings and reserves, with a full audit trail and undo for every move.",
              ],
              [
                "Vision",
                "Paydays become a short review-and-confirm instead of a manual allocation session, and the budget stays funded between paydays.",
              ],
              [
                "Why not just YNAB?",
                "YNAB has no scheduled transfers between categories, no leftover sweep, no paycheck detection rules, and no wishlist that reads savings balances. CoinSorter fills those gaps without replacing YNAB as the source of truth.",
              ],
            ]}
          />
        </Feature>

        <Feature id="g2" name="Users & scope">
          <Rows
            rows={[
              [
                "Users",
                "One person with one YNAB budget. No accounts, roles or sharing. An optional site password keeps the deployment private.",
              ],
              [
                "Platforms",
                "Web app (Next.js on Vercel) and an Android app with a home-screen widget (Expo).",
              ],
            ]}
          />
          <SimpleTable
            head={["In scope", "Out of scope (for now)"]}
            rows={[
              [
                "Paycheck detection rules; splitting with templates and goal-based quick fills",
                "A rule engine that allocates paychecks automatically (fixed, percentage, fill-to-goal or waterfall)",
              ],
              [
                "Scheduled Funds Day transfers and sweep with a reserves cut",
                "Account aggregators such as Plaid",
              ],
              [
                "Audit log with reversal for every money move",
                "Multi-user support",
              ],
              [
                "Reserves planning, wishlist (Exchange), mortgage, debt and savings planning, Schwab portfolio view",
                "Exporting selected category amounts to a second database in a separate Vercel / Neon project (Phase 2)",
              ],
            ]}
          />
        </Feature>

        <Feature id="g3" name="Goals & success criteria">
          <SimpleTable
            head={["Goal", "What success looks like", "Status"]}
            rows={[
              [
                "G1 Detect income",
                "A saved rule reliably finds the paycheck in YNAB without altering the transaction",
                <StatusBadge key="1" status="live" />,
              ],
              [
                "G2 Split and apply",
                "A paycheck is divided across categories and applied to the YNAB budget in one confirmed action",
                <StatusBadge key="2" status="live" />,
              ],
              [
                "G3 Keep spending funded",
                "Spending categories are topped up from Funds on a schedule, without opening the app",
                <StatusBadge key="3" status="live" />,
              ],
              [
                "G4 Sweep leftovers",
                "Leftovers move to savings, with a share going to emergency and retirement reserves",
                <StatusBadge key="4" status="live" />,
              ],
              [
                "G5 Trust and reversibility",
                "Every move is logged with before / change / after and can be reversed; a safe mode exists for practising",
                <StatusBadge key="5" status="live" />,
              ],
              [
                "G6 Planning",
                "Reserves, wishlist, mortgage, debt, savings and investments in one place",
                <StatusBadge key="6" status="live" />,
              ],
              [
                "G7 Adaptive funds",
                "Funds adjust themselves from real spending activity",
                <StatusBadge key="7" status="planned" />,
              ],
            ]}
          />
          <p className="text-sm font-semibold">Non-negotiable quality bars</p>
          <ul className="ml-5 list-disc space-y-1 text-sm">
            <li>Never write to, tag or delete YNAB transactions.</li>
            <li>Never exceed YNAB's 200 requests / hour (guard at 180).</li>
            <li>
              Config can be deleted freely; history can never be destroyed by
              it.
            </li>
            <li>Runs on the free Vercel Hobby plan.</li>
          </ul>
        </Feature>

        <Feature id="g4" name="Constraints & decisions">
          <SimpleTable
            head={["Decision", "Reason"]}
            rows={[
              [
                "YNAB Personal Access Token only; no login system",
                "Single user; simplest secure option",
              ],
              [
                "One Turborepo monorepo with shared TypeScript for web and mobile",
                "Share types, validators and the API between apps",
              ],
              [
                "Expo / React Native for mobile, widget via react-native-android-widget",
                "Reuse TypeScript; native home-screen widget",
              ],
              [
                "Android minSdkVersion 29",
                "Target device (Note 20 Ultra) is Android 10",
              ],
              [
                "Vercel Hobby plan: native cron once per day, imprecise",
                "Cost. Hybrid checking (manual, on app load, daily cron) all go through one function so upgrading is a config change",
              ],
              [
                "Drizzle ORM on Neon Postgres",
                "Serverless Postgres with a typed schema",
              ],
              [
                "Rules versus history",
                "A rule is a disposable routine; a match or a money move is a real record. Deleting a rule never blocks on or erases history (nullable foreign key plus a name snapshot)",
              ],
              [
                "Cache-first reads; only explicit refreshes call YNAB / Schwab",
                "YNAB bans a token for an hour after exceeding 200 calls",
              ],
              [
                "YNAB transactions are read-only to the app",
                "Trust: income records are never altered",
              ],
              [
                "Local Testing firewall (safe mode)",
                "Lets every money move be practised with no YNAB writes; turning it off deletes the practice data",
              ],
              [
                "Daily cron may move money (Funds Day, Sweep)",
                "Real writes, same code path as the manual button, each engine behind its own Enabled switch",
              ],
              [
                "Every new page must be in the nav bar",
                "Keeps every page reachable",
              ],
              [
                "Brand colour: light teal and white (hue 195)",
                "Single theme source shared by web and mobile",
              ],
            ]}
          />
        </Feature>

        <Feature id="g5" name="Open questions & ideas">
          <p className="text-sm font-semibold">
            Open product questions
          </p>
          <ul className="ml-5 list-disc space-y-1 text-sm">
            <li>
              Exact allocation semantics for an automatic split: fixed amount,
              percentage, fill-to-goal or priority waterfall.
            </li>
            <li>
              Whether paycheck-check frequency should be set per rule instead of
              globally.
            </li>
            <li>
              &ldquo;Stale money&rdquo; detection: flagging category balances
              that have sat idle as candidates for a higher-yield home.
            </li>
          </ul>
          <p className="text-sm font-semibold">
            Ideas from the original feature map not yet built
          </p>
          <SimpleTable
            head={["Idea", "Notes"]}
            rows={[
              [
                "Free account aggregator (e.g. Plaid) as an alternative to YNAB",
                "No code today",
              ],
              [
                "Funds that adjust from weekly / bi-weekly / monthly spending activity",
                "Month-history averages are shown on Home but not fed back",
              ],
              [
                "Reserve funding as a percentage or flat amount of each paycheck",
                "Reserves are funded by hand in a split and by the sweep cut",
              ],
              [
                "Managing scheduled transactions and showing their impact",
                "Scheduled transactions are cached and displayed only",
              ],
              [
                "High-yield savings rate tracking; market-rate comparison for debts",
                "Planning page has a growth calculator and a debt planner",
              ],
              [
                "Second-database export (Phase 2)",
                "Architecture leaves room (decoupled YNAB client)",
              ],
            ]}
          />
        </Feature>
      </TopicLayout>
    </GuideSection>
  );
}

const STATUS_ROWS: [string, string, Status, string][] = [
  [
    "1",
    "Accounts layer",
    "partial",
    "YNAB only; an aggregator such as Plaid is not built",
  ],
  [
    "2",
    "Income detection",
    "live",
    "Rules with wildcard payee, memo and day-of-month matching; opt-in automatic checks",
  ],
  [
    "3",
    "Income → budget",
    "partial",
    "Detection can be automatic; splitting is a deliberate manual confirm",
  ],
  [
    "4",
    "Target goals",
    "live",
    "Goal math (weekly / monthly / yearly); goal edits write to YNAB",
  ],
  [
    "5",
    "Dynamic funds",
    "partial",
    "Funds goal = wired Spending goals × a user-set multiplier; activity-driven adjustment planned",
  ],
  ["6", "Funds Day", "live", "Daily cron or manual; per-rule scalar"],
  [
    "7",
    "Sweep Day",
    "live",
    "Daily cron or manual; 80 / 10 / 10 split to Savings, Emergency and Retirement",
  ],
  [
    "8",
    "Templates & options",
    "partial",
    "Templates, goal quick-fills, scale and split live; reserves percent / flat planned",
  ],
  [
    "9",
    "Audit log",
    "live",
    "Before / change / after; reversal for every move",
  ],
  [
    "10",
    "Schedule",
    "partial",
    "Goal-based schedule live; scheduled-transaction management planned",
  ],
  [
    "11",
    "Reserves",
    "partial",
    "Emergency planning, coverage and sweep cut live; percent / flat funding planned",
  ],
  [
    "12",
    "Transactions",
    "live",
    "Search and filters; unions YNAB with CoinSorter's own moves",
  ],
  [
    "13",
    "Investments",
    "partial",
    "Schwab accounts and positions; manual refresh; weekly reconnect",
  ],
  [
    "14",
    "Mortgage",
    "live",
    "Amortization, PMI removal, target payoff, market rates",
  ],
  ["15", "Exchange", "live", "Web board and Android widget"],
  [
    "16",
    "Development pages",
    "early",
    "Planning (Savings + Debt) and Test live; HYSA tracking and market-rate comparison planned",
  ],
  ["17", "Home", "live", "Snapshot with drill-down"],
];

export function PlanTab({
  active,
  onSelect,
}: {
  active: string;
  onSelect: (id: string) => void;
}) {
  return (
    <GuideSection
      id="plan"
      title="Project plan"
      subtitle="Where the project is, where it is going, and what could get in the way."
    >
      <TopicLayout
        topics={PLAN_TOPICS}
        active={active}
        onSelect={onSelect}
        label="Plan topics"
      >
        <Feature id="pl1" name="Roadmap">
          <SimpleTable
            head={["Phase", "Scope", "Status"]}
            rows={[
              [
                "0 Scaffold",
                "Monorepo, schema, API and YNAB client, Neon and Vercel provisioned, GitHub connected, production promoted",
                <StatusBadge key="0" status="live" />,
              ],
              [
                "1 MVP and beyond",
                "Paycheck rules, manual / on-load / cron checks, distribution, then the full page set: Home, Budget, Distribution, Exchange, Investments, Mortgage, Reserves, Schedule, Transactions, Planning, Guide",
                <StatusBadge key="1" status="live" />,
              ],
              [
                "2 Data export",
                "Export selected category amounts to a second Neon database in a separate Vercel project",
                <StatusBadge key="2" status="planned" />,
              ],
              [
                "Later: mobile",
                "Android device testing is under way; the Exchange widget is live. An EAS build has not been started (testing uses Expo Dev Client)",
                <StatusBadge key="3" status="partial" />,
              ],
            ]}
          />
        </Feature>

        <Feature id="pl2" name="Delivery status">
          <SimpleTable
            head={["#", "Capability", "Status", "Notes"]}
            rows={STATUS_ROWS.map(([n, name, status, note]) => [
              n,
              name,
              <StatusBadge key={n} status={status} />,
              note,
            ])}
          />
          <p className="text-muted-foreground text-xs">
            Confirmed working in production: both daily crons, saved
            configuration, the Exchange widget and the Reserves Emergency chart.
          </p>
        </Feature>

        <Feature id="pl3" name="Backlog & next steps">
          <SimpleTable
            head={["Priority", "Item", "Why"]}
            rows={[
              [
                "Now",
                "Guard against running Funds Day or Sweep twice in one day (manual then cron)",
                "Both move real money; no de-duplication exists",
              ],
              [
                "Now",
                "Patch cached balances after a real write",
                "Screens stay stale until the next refresh",
              ],
              [
                "Now",
                "Refresh stale texts (Local Testing helper, Edit Mode comment, cache comment)",
                "They contradict real behaviour",
              ],
              [
                "Next",
                "Attach the Vercel deployment to a real domain",
                "Pending since the first release",
              ],
              [
                "Next",
                "Warn when a transaction is already distributed through the other path",
                "Rule match and direct distribution can both split one deposit",
              ],
              [
                "Next",
                "Sort what is cosmetic from what is functional for the MVP",
                "Planned",
              ],
              [
                "Next",
                "Convenience features and regrouping of pages",
                "Planned (the Planning merge is a first step)",
              ],
              [
                "Next",
                "Remove the unused PaycheckWidget file",
                "Widget is unregistered and unused",
              ],
              [
                "Later",
                "Activity-driven funds; reserve percent / flat funding; scheduled-transaction management",
                "Original feature map",
              ],
              [
                "Later",
                "Anchor date for bi-weekly Sweep so it can run automatically",
                "Bi-weekly is manual-only today",
              ],
              [
                "Later",
                "HYSA tracking and market-rate comparison on Planning",
                "Original feature map",
              ],
              [
                "Later",
                "EAS build for Android; Phase 2 data export",
                "Roadmap",
              ],
            ]}
          />
        </Feature>

        <Feature id="pl4" name="Risks & known gaps">
          <SimpleTable
            head={["Risk", "Impact", "Current mitigation"]}
            rows={[
              [
                "Duplicate Funds Day / Sweep run on the same day",
                "Money moved twice",
                "Reverse from the log; no automatic guard yet",
              ],
              [
                "Sweep on a category with no goal",
                "Whole balance swept",
                "Only tick Sweep for categories with a goal",
              ],
              [
                "Stale cached numbers drive a cron run",
                "Amounts based on old balances",
                "Hourly auto-refresh; manual refresh before the day",
              ],
              [
                "YNAB rate limit (200 / hour)",
                "Token banned for an hour",
                "Call log; checks stop at 180",
              ],
              [
                "Writes are sequential with no database transaction",
                "A failure leaves a partial result",
                "Per-split status, failure reason, partial reverse",
              ],
              [
                "API has no user authentication beyond the optional site password",
                "Anyone who can reach the site can act",
                "Set SITE_PASSWORD; cron routes use CRON_SECRET",
              ],
              [
                "Schwab refresh token lasts 7 days",
                "Investments goes stale",
                "Reconnect prompt in the gear menu",
              ],
              [
                "Hobby cron timing is imprecise",
                "Runs sometime within the hour",
                "Day-level schedules only",
              ],
            ]}
          />
          <Limits
            items={[
              "Day-of-month schedules skip months that lack that day (e.g. the 31st).",
              "A missed cron day is not caught up.",
            ]}
          />
        </Feature>
      </TopicLayout>
    </GuideSection>
  );
}
