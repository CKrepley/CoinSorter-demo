# CoinSorter — How the whole app fits together

Companion to [`app-flowchart.mmd`](./app-flowchart.mmd) (the full diagram). Read
the diagram for the shape, this file for the *why* and the mechanics behind each
box.

**Sources.** Built from the doc comments and bodies of the code under `packages/api`, `packages/db`,
`apps/web/src/app/api`, `apps/web/src/proxy.ts`, and `apps/expo`. Where this file
and the code disagree, the code wins.

---

## 1. What the app is, in one paragraph

CoinSorter is a single-user automation layer on top of **YNAB** (a budgeting app).
YNAB owns the real budget; CoinSorter owns everything YNAB can't express: a
*rule* that recognises a paycheck, a *split* that says where each dollar of it
should go, *wiring* that links categories together (Funds → Spending → Savings →
Reserves), *scheduled engines* that move money along those wires every week or
month, and planning pages (reserves priority, wishlist purchasing power,
mortgage, debt). It reads YNAB, caches what it reads, and — only when told to and
only when its safety switch is off — writes budgeted amounts back.

Three rules shape nearly every design decision:

1. **YNAB transactions are read-only.** A detected paycheck is a fact in *our*
   DB; the real transaction is never tagged or edited. Only *category budgeted
   amounts* are ever written.
2. **YNAB is rate limited** (200 calls/hour; a 429 bans the token for an hour). So
   pages never call YNAB. They read a DB cache. Only a handful of named code
   paths refresh it.
3. **Rules are disposable, history is sacred.** A paycheck rule or transfer rule can
   be edited or deleted freely and must never block on, or cascade into, the
   records of money that moved.

---

## 2. The layers

```
Browser / Android phone
        │
        ▼
 proxy.ts password gate (apps/web)           ◄── Vercel Cron (own CRON_SECRET check)
        │
        ▼
 Next.js pages  ──tRPC over HTTP──►  appRouter (13 routers)  ──►  services  ──►  Drizzle ──► Neon Postgres
                                                                     │
                                                                     └──► ynab-client / schwab-client ──► YNAB / Schwab
```

| Layer | Where | Job |
| --- | --- | --- |
| Gate | `apps/web/src/proxy.ts`, `lib/site-auth.ts`, `/login`, `/api/site-auth` | Optional site-wide password. `SITE_PASSWORD` unset ⇒ no gate at all. |
| Web | `apps/web/src/app` | Pages, nav, settings menu. Every page reads cached data. |
| Mobile | `apps/expo` | 7-tab Android app + home-screen widget, same tRPC API. |
| API | `packages/api/src/router/*` | Thin tRPC procedures: validate input, call a service or run a trivial query. |
| Services | `packages/api/src/services/*`, `lib/*` | The real logic. Anything that touches YNAB lives here. |
| DB | `packages/db/src/schema/*` | Drizzle tables (Neon via `neon-http`, which has **no transactions**, so multi-row work is sequential upserts). |
| Wire clients | `packages/ynab-client`, `packages/schwab-client` | Hand-written `fetch` wrappers. Nothing else in the repo talks HTTP to those services. |
| Shared | `packages/validators`, `packages/ui`, `tooling/*` | Zod schemas, shadcn-style primitives, lint/tailwind/ts config. |

`tRPC` context (`trpc.ts`) hands every procedure the `db` and a YNAB client built
from `YNAB_PAT`. There's no session: every procedure is `publicProcedure`, and the
password gate in front of the whole site is the only access control.

---

## 3. The cache-first data model (the most important idea)

Every page that shows YNAB data reads a **singleton cache row** in Postgres.

| Cache table | Filled by | YNAB calls | Read by |
| --- | --- | --- | --- |
| `ynab_category_cache` | `refreshCategoriesCache()` | 2 (categories + current month for Ready to Assign) | `getCachedCategories()` → nearly every page |
| `ynab_transaction_cache` | `refreshTransactionsCache()` | 3 (accounts, all transactions, scheduled transactions) | Transactions, Home, Debt (linked balances), paycheck memo re-check |
| `ynab_category_month_history_cache` | `refreshMonthHistoryCache()` | 1 per month back (default 2), fired in parallel (`Promise.all`) | Budget page averages |
| `schwab_portfolio_cache` | `refreshPortfolio()` | Schwab accounts+positions | Investments, Home |

**Who is allowed to call a `refresh*`:**

- The **Settings menu** buttons (manual).
- `refreshYnabCacheIfDue()` — an **hourly opportunistic refresh** of categories +
  transactions (5 calls), triggered by `ynab.refreshIfDue`. The web calls it once
  per app load from the settings menu; the Expo app calls it on mount, hourly, and
  on foreground resume. It has its *own* throttle timestamp
  (`AppSettings.lastYnabAutoRefreshAt`), so a manual refresh doesn't push it back,
  and it refuses to run when the rolling-hour usage is ≥ 180. It can be switched
  off (`ynabAutoRefreshEnabled`). It deliberately does **not** touch month history.
- Month history refresh is **manual only**.

**Rate-limit accounting.** Every `createYnabClient` call site passes an `onCall`
logger that inserts a row into `ynab_api_call_log` (`endpoint`, `triggeredBy` =
`manual | automatic | opportunistic`, optional `paycheckRuleId`).
`getRollingHourUsage()` counts rows from the last hour; `runPaycheckCheck` and
`refreshYnabCacheIfDue` both abort at 180 of the real 200. The settings menu shows
the live count. (The client in tRPC context has no logger — it's used only for
`ynab.ping`.)

**Plan resolution.** YNAB renamed "budget" to "plan" (`/plans/{id}/...`);
`ynab-client` takes `planId` everywhere. `resolvePlanId()` returns the pinned
`YNAB_BUDGET_ID`. It must stay pinned: the token also sees an archived plan, and
without the pin the app silently picks whichever the API lists first.

### The local overlay: "previewed" rows move real-looking numbers

`getCachedCategories()` doesn't return the raw cache row. It layers two overlays:

1. **`getLocalDistributionOverlay()`** reads every history row with
   `status = "previewed"` from all four history tables and sums their splits per
   category:
   - Distribution / direct distribution: `+amount` on the category and the same
     total *off* Ready to Assign (`rtaTotal`).
   - Transfer: `−amount` Funds category, `+amount` Spending category.
   - Sweep: `−amount` Spending, `+amount` Savings. (The code only moves the swept
     amount to Savings here, not the Reserves cut — see [§8](#8-sweep-budgets-and-the-reserves-cut).)

   Transfer and Sweep don't change Ready to Assign, since they move money between
   categories that already hold budgeted money.
2. **`getLocalTestingGoalOverlay()`** swaps in simulated goal targets from
   `local_testing_category_goal_override`, but only while Local Testing is
   *currently* on.

Because the overlay is computed on every read and never stored, a real "Refresh
from YNAB" and the overlay never fight over a row, and reversing a preview works
for free: a `reversed` row stops matching `status = "previewed"` and drops out of
the sum on the next read.

---

## 4. The Local Testing firewall

A toggle in the settings menu (`AppSettings.localTestingEnabled`, **default off =
real writes**). Read by `isLocalTestingEnabled()`. Every service that could write
to YNAB checks it first:

```mermaid
flowchart LR
    A["applyDistribution / applyDirectDistribution /<br/>logTransfer / logSweep /<br/>setCategoryGoalTargets"] --> B{"isLocalTestingEnabled"}
    B -- on --> C["Insert history row<br/>status = previewed<br/>NO YNAB client with allowWrites"]
    B -- off --> D["Insert history row<br/>status = applying<br/>+ ynabMonth"]
    D --> E["applySplitsSequentially<br/>one PATCH at a time,<br/>stop at first failure"]
    E -- all ok --> F["status = applied"]
    E -- one threw --> G["status = failed<br/>failureReason, per-split appliedError"]
    C --> H["Overlay moves local numbers"]
    F --> I["Next real refresh replaces the cache;<br/>overlay ignores applied rows"]
```

Details worth knowing:

- **`allowWrites`** is a hard gate inside `ynab-client`: the mutating calls throw
  unless the client was created with it. The firewall-on path never creates such a
  client.
- **Sequential, stop-on-first-failure** (`lib/apply-splits-sequentially.ts`). Writes
  are never parallel — both to respect the rate limit and so "how far did it get" is
  unambiguous. (Reads aren't held to this: month history fetches run in parallel.) Each split records `applied` / `appliedError`.
- **Atomic enough per split.** Transfer is a two-leg move (Funds down, Spending up);
  if the second leg throws, a best-effort compensating write restores the first.
  Sweep generalises this to N legs (`applyLegs` in `sweep-history.ts`): any failure
  undoes the legs already applied before rethrowing.
- **`budgeted` is absolute in YNAB's PATCH, not a delta.** `applyCategoryBudgetDelta`
  reads the month, adds the delta, and writes the absolute value, hiding that
  from callers.
- **Reverse** of a previewed row is local (`status → reversed`). Reverse of an
  applied/failed row issues the *opposite real writes* for only the splits marked
  `applied`, landing on `reversed` or `reverse_failed` (never silently "reversed"
  when the real budget may still be off). Sweep reverses the stored legs in
  reverse order, so an entry logged before the Reserves cut reverses its original
  two legs and a later one reverses all of its legs.
- **Turning the toggle OFF cleans up.** `setLocalTestingEnabled(false)` calls
  `reverseAndDeleteLocalTestingData()`: hard-deletes every `previewed`/`reversed`
  distribution, direct distribution, transfer and sweep row and clears the
  goal-override table. This is safe because a `previewed`/`reversed` row can only
  exist from firewall-on activity (a real write would be `applied`/`failed`/`reverse_failed`).
  The settings menu then invalidates the affected queries so the UI drops the rows
  immediately. Turning it on does nothing special.
- **Delete guards.** The hard-delete is allowed only for `previewed` and `reversed`
  rows (`deleteDistribution`, `deleteDirectDistribution`, and the inline guards in
  the transfer and sweep routers). `applied`, `failed`, `reverse_failed` and
  `applying` are refused with "reverse it first": an un-reversed real entry is the
  only record that money moved.
- **Reverse/delete reopens the paycheck.** Reversing or deleting a rule-based
  distribution resets its `paycheck_rule_match` to `matched` and nulls
  `processedMemo`, so the paycheck can be distributed again (not on
  `reverse_failed`; a failed reverse leaves the match untouched). Reversing a
  *direct* distribution is terminal — it doesn't reopen the source transaction.
  `reverseDistribution` undoes only splits with `applied = true`, flipping each to
  false as it goes; Transfer's reverse is the mirror image of its apply
  (Spending down first, Funds restored on failure) and, like Sweep's, targets the
  `ynabMonth` recorded at apply time, throwing if it's missing.
- **Deliberate exemption.** The `/test` page's two buttons
  (`testAssignDollarToMiscellaneous`, `testSetFundsPersonalGoal`) always write for
  real, regardless of the toggle.
- **What it doesn't cover:** transaction data (never written at all) and the
  `refresh*` reads.

The nav shows an amber **Local Testing** badge whenever it's on (shared
`useLocalTestingStatus()` hook), and the two distribute confirm dialogs change
their wording ("nothing written to real YNAB" vs "writes directly to your real
YNAB budget").

---

## 5. Paycheck detection → distribution (the original purpose)

### 5.1 Rules (`paycheck_rule`)

A rule is a routine, not history:

- `payeeName` — exact name, or contains `*` wildcards (case-insensitive, anchored to
  the whole name). Exact payees resolve to a payee id first (`findPayeeByName`,
  then `findTransactionsForPayee`). **Wildcard payees** can't be searched
  server-side, so the check pulls *every* transaction since the lookback date and
  filters locally — for payees whose name has a changing reference suffix.
- `datePattern` — `{type: "monthly_days", days: [...], toleranceDays}`; compares
  day-of-month only (a tolerance window crossing a month boundary isn't handled —
  documented limitation).
- `memoPattern` — same wildcard syntax, with two special cases: **empty** (default)
  = memo must be genuinely blank (a non-blank memo means someone already handled
  it); a bare `*` = memo must be non-blank.
- `lookbackAmount` + `lookbackUnit` (days/weeks/months) — how far back a check searches.
- `templateSplits` — a saved starting split (see 5.4).
- `isActive`.

### 5.2 The one detector

`runPaycheckCheck({triggeredBy, ruleId?})` in `paycheck-check.ts` is the *only*
place paychecks are detected. Three paths feed it:

| Path | Trigger | Notes |
| --- | --- | --- |
| Manual | Settings menu → "Check Rules" | `ruleId` omitted ⇒ every *active* rule |
| Opportunistic | `paycheck.checkIfDue` on app load | Compares now to `check_settings.lastAutomaticCheckAt + frequencyMinutes`, so can be finer than daily — bounded by how often you open the app |
| Cron backstop | `/api/cron/check-paychecks`, 13:00 UTC daily | Skips if `check_settings.automaticEnabled` is false |

It aborts if rolling-hour usage ≥ 180, logs every YNAB call, then for each rule:
fetch candidate transactions → keep **inflows only** (`amount > 0`) → date pattern
→ memo pattern → skip if `ynabTransactionId` already has a match (the UNIQUE column
is the idempotency guard) → insert a `paycheck_rule_match` with
`ruleNameSnapshot`/`payeeNameSnapshot` copied in. When triggered `automatic`, it
stamps `lastAutomaticCheckAt`.

### 5.3 Why matches are filtered again on read

`listPaycheckMatches()` re-runs `matchesMemoPattern` against the *cached*
transaction's memo. A still-`matched` row whose memo no longer satisfies its rule
(someone annotated it in YNAB since) is hidden, so it doesn't sit forever as an
actionable match. That only works after a transactions refresh. Already
previewed/distributed matches are history and always stay. A match whose rule was
deleted falls back to "blank memo only".

### 5.4 Splitting and applying

The Distribution page shows each qualifying match (`status === "matched"`) with a
**Distribute** button that opens `DistributeForm` in a dialog. (`/distribution/[matchId]`
is the same form as a standalone page.)

- **Seeding.** The form pre-fills from the rule's `templateSplits` (amounts plus
  hidden category/group ids) — a plain starting point, never auto-applied, fully
  editable; a **Default** button re-pulls it. Templates are edited in
  `RuleTemplateForm` using the same grid.
- **Entry grid** (`CategorySplitGrid`, shared by all three forms). Groups render as
  cards in a fixed order (Bills, Subscriptions, Credit Card Payments, Provisions,
  Savings, Funds, then others alphabetically, "Internal Master Category" last).
  Inputs are text boxes backed by a safe arithmetic parser (`19.99+ .01`), no
  `eval`. Hidden categories/groups count as **$0** in every total without
  destroying what was typed. **Quick** dialog: *Scale* (multiply visible amounts by
  a %) and *Split* (add an even share of a dollar total). Per-group
  Weekly/Bi-Weekly/Monthly/Remaining-Goal buttons seed only that group from the
  categories' goals via `goalPeriodAmounts` (and, for Funds, the *computed* goal —
  see §7).
- **Header stats.** Amount to Distribute (the match's own fixed total) / Assigned /
  Still Available. Assigning **less** than the paycheck is allowed; the button is
  disabled at $0 assigned or when Still Available is negative. The submitted total
  is whatever was assigned, so `DistributionSubmissionSchema` (splits must sum to
  that total) is satisfied by construction. The match still leaves `matched`, so
  the leftover isn't tracked against it.
- **Confirm → apply.** Clicking Distribute opens a confirm dialog (item table + total),
  then `distribution.apply` → `applyDistribution`:
  1. Re-reads the match; builds a YNAB client (`allowWrites` only if the firewall is off).
  2. Gets the current month, inserts `distribution_history` (status `previewed` or `applying`).
  3. Inserts a `distribution_split` row per category, each carrying
     `balanceBefore/After` captured client-side at submit time (the log's
     before/amount/after grid).
  4. Firewall on: set the match to `previewed` and store a would-be
     `processedMemo` ("Processed - YYYYMMDDHHSSA") **only on our row** — it's never
     written to the YNAB transaction. Firewall off: sequential per-split
     `applyCategoryBudgetDelta`, marking `applied`/`appliedError` on each split;
     finish as `applied` or `failed` (match status → `distributed` or `error`).
- **Delete safety.** `distribution_history.paycheckRuleMatchId` is a plain FK (no
  cascade, no set-null), so a distributed match can't be deleted; the router
  turns the FK violation into a friendly error.

### 5.5 Direct distribution (Ready to Assign without a rule)

A positive inflow transaction can be split directly from the **Home page's** Ready
to Assign control (`DistributeReadyToAssignButton` → `DirectDistributeForm`), which
offers the latest eligible, not-yet-distributed inflow. (The Transactions page has
no distribute button; it only *displays* the resulting log entries.)
`distribution.direct.getOrCreate` is idempotent on `ynabTransactionId` and creates
a `direct_distribution` row (`status: pending`) **without calling YNAB**.
`applyDirectDistribution` then mirrors `applyDistribution` against that row, with
`direct_distribution_split` children. The form's header reads the *live* Ready to
Assign from the category cache and seeds amounts as "2 weeks of every goal"
(`goalSeededAmounts`) — a pre-fill, not a constraint.

> **Open seam:** the header shows live
> Ready to Assign, but the submission is still validated against the *transaction's*
> amount. The header can read "plenty left" while the button stays disabled. Fixing it
> means deciding what a direct distribution actually distributes — a product decision.

### 5.6 The log

`listDistributionLog()` merges the rule-based and direct histories for the
Distribution Log (`LogEntryCard`: title/status/timestamp, collapsible splits grouped
by YNAB category group, a before/amount/after column grid, Reverse/Delete).
Status colouring: previewed = amber "simulated", applied = green,
failed/reverse_failed = red. Three button buckets: previewed → "Reverse & Delete"
(local); applied/failed/applying → standalone "Reverse" (real undo, row stays);
only `previewed` and `reversed` rows can be deleted. The log is capped at 100 rows
per source, and direct distributions still `pending` (created but never applied)
are excluded. The Reverse/Delete buttons only appear in **Edit Mode**.

---

## 6. Wiring: how categories are linked

The app's money-moving engines don't invent relationships — they follow **wires**
you draw on the Distribution page. Two separate tables, because one Spending
category is wired to *two* things at once:

| Table | Meaning | Constraint | Edited via |
| --- | --- | --- | --- |
| `reservoir_rule` | Spending category ← **Funds** category (its weekly/monthly source) | `spendingCategoryId` UNIQUE | `reservoir.wires.set/remove`, the `WiringDiagram` inside **TransferSection** on `/distribution` |
| `savings_sweep_rule` | Spending category → **Savings** category (where excess goes) + `sweepEnabled` | `spendingCategoryId` UNIQUE; `savingsCategoryId` nullable | `savingsSweep.wires.set/remove`, the `WiringDiagram` inside **SweepSection** on `/distribution`; the per-category "Sweep" checkbox (`wires.setEnabled`) in Budget Targets on `/budget` |

Names are legacy: `reservoir_rule.savingsCategoryId` actually holds the **Funds**
category (the left side reads the YNAB group literally named "Funds"). The
`Reservoir` name is a leftover of an earlier "dual-stage reservoir" check engine
that was deleted — the tables/router stayed to avoid a migration, and
`reservoir_check_settings` is config only; nothing reads it. A savings/funds
category can back many Spending categories; a Spending category has at most one
of each wire.

`WiringDiagram` draws SVG wires; click a left node to arm it, then a right node to
wire. It's only clickable in **Edit Mode**. The editable instances live in the
Distribution page's **TransferSection** (Funds ⇄ Spending) and **SweepSection**
(Spending ⇄ Savings, `reverseLayout`), so the wiring is edited right next to the
engine that uses it. (Older notes say the Budget page; it no longer is. Budget only
renders the read-only `FullWiringOverview` and the Sweep checkbox.)
`showGoals` shows each category's goal with a Weekly/Bi-Weekly/Monthly toggle.
Wire-crossing is minimised by sorting the right column by its hub's index, so a
hub's targets form a contiguous block and re-sort automatically on every wire
change. `FullWiringOverview` is a barycenter-sorted Sankey-style combined view.

---

## 7. Goals, amortization and "computed Funds goals"

Everything amount-driven comes from YNAB category **goals** (`goalType` TB/TBD/MF/
NEED/DEBT, target, cadence, target month, `goalOverallLeft`):

- `goalPeriodAmounts` / `goalAmountForPeriod` amortize a goal to weekly / bi-weekly /
  monthly / yearly figures (periodic types by cycle length; by-date types from
  `goalOverallLeft` over the remaining time).
- This math exists **twice**: in `goal-category-table.tsx` (browser) and
  `packages/api/src/lib/goal-math.ts` (server copy for the cron).
  `goalPeriodAmounts` returns weekly, monthly and yearly on the server;
  `goalAmountForPeriod` there is limited to weekly/monthly, while the web version
  adds biweekly as `weekly × 2`. `apps/web` depends on `@coinsorter/api`, never the
  reverse, so the copy is intentional.
- **Amortization constants/edge cases:** 30.44 days per month, 365.25 per year;
  cadences 3–12 use `(cadence − 1)` months and ignore frequency; the by-date branch
  (TBD, and NEED/DEBT with cadence 0 plus a target date) returns null when nothing is
  left to fund or the date has passed. The comment says: keep them in sync by hand.
- **Funds categories show a computed goal.** A Funds category (the wiring hub)
  doesn't use its own real goal; `computeWiredGoalByHubId` /
  `withComputedFundsGoals` give it the *sum of its wired Spending categories'
  goals* for the selected period (shown with "≈"). Reused by the Distribute modals'
  goal buttons and the Schedule page's Funds section so it reads the same
  everywhere.
- **Writing goals.** `ynab.setCategoryGoalTargets` is the real YNAB write behind
  both the Budget page's Save and the Schedule page's inline Target edit. YNAB's
  goal PATCH honours only `goal_target`/`goal_target_date`, so cadence can't be
  changed by accident. After a real write, `patchCachedCategoryGoal` patches the
  cached row from YNAB's own PATCH response instead of spending two more calls on a
  full refresh (matters because the Schedule page can fire one write per field
  blur). With the firewall on, it upserts into
  `local_testing_category_goal_override` instead.
- **Budget "what-if" layer.** The Budget page's per-category target adjustments
  and the Overage Multiplier. The multiplier is stored in `AppSettings`
  (`budgetOverageMultiplier`) so it survives devices/previews; the per-category
  what-if adjustments are still `localStorage` (per-browser scratch by design).

---

## 8. Funds Day Transfer, Sweep Budgets, and the daily cron

These two engines live on `/distribution` and share structure: a **config**
(rule/settings, freely editable), a **preview computed from live cached
categories**, a **log** (history, reversible), and both a **manual button** and an
**automatic daily run**.

### 8.1 Funds Day Transfer (Funds → Spending)

- Config: `transfer_rule` — name, cadence (`weekly`|`monthly`), `dayOfWeek`/`dayOfMonth`,
  `scalarPercent` (100 = exactly the goal), `active`. Several rules can be active,
  each on its own day, but the web UI shows only the first.
- **It starts switched on.** If no rule exists, `TransferSection` creates one on a
  visit to `/distribution`: "Funds Day", weekly, Friday, 100%, and `active` (the
  column default). Once Funds⇄Spending wires exist, the cron moves money on Fridays
  without anyone enabling it (previews only while Local Testing is on).
- Amount per `reservoir_rule` wire = the wired **Spending** category's goal for the
  rule's period (via `goalAmountForPeriod`) × `scalarPercent / 100`, rounded; zero
  or negative amounts are skipped. Neither the button nor the cron checks the Funds
  category's balance, so a move can take it negative.
- Each split records Funds and Spending ids/names plus the **Spending** category's
  balance before/after (the side that gains).
- `logTransfer` (firewall-aware) writes: Funds `−amount`, Spending `+amount`, with a
  compensating write if the second leg fails. `transfer_rule` deletion leaves
  `transfer_history.transferRuleId` null and keeps `ruleNameSnapshot`.

### 8.2 Sweep Budgets (Spending → Savings, plus Reserves)

- Config: `sweep_settings` singleton (`enabled`, `targetGroupName` default "Spending",
  cadence weekly/biweekly/monthly, day fields) + per-wire `sweepEnabled` and a
  Savings destination on `savings_sweep_rule`.
- Excess per eligible wire = `max(0, spending.balance − spending.goalTarget)`. A
  category with no goal therefore sweeps its **whole balance**.
  (`sweep_settings.targetGroupName` exists, but the client and the cron both
  hard-code "Spending".)
- **Reserves cut (`sweep-reserves.ts`).** `SWEEP_RESERVE_PERCENT = 20`, split 50/50:
  10% to the Reserves group's **Emergency** category and 10% to **Retirement**,
  each rounded to whole cents, with the rounded half going to Emergency and the
  remainder to Retirement. `logSweep` computes this **server-side** — a client can't
  dictate the amounts — and stores it as `reserveAllocations` on each split. The
  legs per split are: Spending `−amount`, Savings `+(amount − reserveTotal)`, each
  Reserves category `+allocation`. If Emergency or Retirement isn't found in the
  cached Reserves group, `logSweep` **throws before logging or writing anything**
  (a silent 100%-to-Savings sweep isn't what was asked for). Entries logged before
  the cut have no `reserveAllocations`, which means "all to Savings", and are never
  backfilled. `savingsSweep.history.preview` powers the confirm dialog and the Sweep
  diagram's "(stays in Savings | goes to Reserves)" labels and Reserves node.
- **Biweekly is never automated** — there's no anchor date to know which of the
  two weeks is "on".

### 8.3 The daily cron

`/api/cron/run-scheduled-money-moves` (14:00 UTC) → `runScheduledMoneyMoves()`:

1. `getCachedCategories()`; none ⇒ nothing to schedule against. It **never refreshes
   from YNAB first**, so it works from whatever snapshot the last app visit or manual
   refresh left, and both engines share that one snapshot (the sweep doesn't see the
   same run's transfer).
2. `runScheduledTransfers`: every **active** `TransferRule`; `isDueToday` compares
   today's weekday / day-of-month; builds splits server-side (port of the browser's
   `computeTransferSplits`) and calls `logTransfer({triggeredBy: "automatic"})`.
3. `runScheduledSweep`: needs `sweep_settings.enabled` and due-today; builds splits
   from `sweepEnabled` wires; calls `logSweep({triggeredBy: "automatic"})`.
4. Sequential, not parallel, so two real-money paths never race on one tick.
   Returns a per-rule/per-engine result with the reason for any skip.

No new toggle was added: the existing Enabled switches on the Distribution page
gate it, and the Local Testing firewall still decides whether a due run writes for
real or only previews. This is deliberate: real writes, same as the manual trigger.

---

## 9. The pages, and how each connects

All pages share the layout (theme, Edit Mode, tRPC provider, `TopNav`, `SettingsMenu`).
The nine main pages use the **`page.tsx` server shell + `page-client.tsx`** pattern:
`page.tsx` calls `prefetch()` for DB-only queries and wraps the client in
`HydrateClient`. **Rule:** only prefetch a query after confirming its procedure never
calls YNAB/Schwab live.

| Page | Reads (cache/DB) | Writes | Notable connections |
| --- | --- | --- | --- |
| **`/` Home** | category cache, transaction cache, `ynab.monthHistory.list` (Avg Balance/Activity/Assigned columns), `investments.portfolio`, mortgage settings + market rates, exchange board, `savingsSweep.wires.list`, `distribution.direct.list` | Ready to Assign → `direct.*` | Categories table (fixed group order, expandable, sign-coloured). Only *category* rows link: Activity deep-links into `/transactions` with the current month's `from`/`to`, Avg Activity by category only; clicking a pie slice or legend row scrolls to and expands that group. Accounts; Unreconciled panel; Scheduled panel (10 rows, "+N more"); Mortgage card (equity, loan, FRED 30-yr/Prime/HELOC-estimate rows); Investments cascade; Exchange capsules (`/exchange?filter=<key>`); a "Sweep Amount" figure computed client-side as the sum of `max(0, balance − goalTarget)` over sweep-enabled wires. The **only** Ready-to-Assign distribute button lives here and targets just the latest eligible inflow; `direct.list` decides which inflow is still pending. |
| **`/distribution`** | rules, matches, log, transfer rules/history, sweep wires/settings/history | rule CRUD, template, apply/reverse, transfer/sweep log | The control room for everything in §5 and §8. Rules area is collapsible; Edit Mode gates some destructive controls. |
| **`/transactions`** | transaction cache **∪** `assignmentLog` | none (read-only) | Seeds its filters once from `?category=&from=&to=` then strips them from the URL; a second "Filtered Balance" column appears when any non-Account filter is active; closed accounts and categories named "(closed)" are excluded. Unions real transactions with all four internal money-movement logs (`listAssignmentLog`, DB-only). Assignment rows drop out when Account/Status are narrowed, join category/search/date filters, and render "—" for running balances. The real-account Running Balance is computed from *all* of that account's transactions (not the filtered set). "Hide reconciled" and "Hide assignments" toggles. |
| **`/schedule`** | category cache, `schedule_hidden_category`, `reservoir.wires.list` + app settings (to compute Funds goals) | goal Target inline edit (real, firewall-aware); `schedule.hiddenCategories.hide/unhide` (DB only, Edit Mode) | Six `GoalCategoryTable`s — Credit Cards, Bills, Subscriptions, Provisions, Reserves, Funds — behind an All/per-section tab switcher. Buckets run shortest cycle first, then by-date, then TB, then no-goal, sorted by Target desc inside; subtotals only when the table has more than one bucket and that bucket more than one row; page-level grand total on "All". Edit Mode turns Target cells into inputs that save on blur via `ynab.setCategoryGoalTargets` (skipped if unchanged; on error the field reverts and shows a warning; success invalidates `distribution.categories.list`). |
| **`/budget`** | category cache, month history, `reservoir.wires.list`, `savingsSweep.wires.list`, app settings | goal targets (real, via a confirm dialog), per-category Sweep checkbox, overage multiplier | Three pie charts, one combined Budget Targets card (always the real "Spending" group) and a read-only `FullWiringOverview`. **Save** writes goals through `ynab.setCategoryGoalTargets`, and also recomputes each wired Funds category's goal from its Spending wires (`buildFundsUpdates`) and writes those in the same Save. The multiplier commits only on Save. The typed monthly goal per category is kept in `localStorage` (`coinsorter:budget-target-saved-monthly`) because YNAB's `goalTarget` is weekly-scaled. Wires are *edited* on `/distribution`, not here. Edit Mode gates the multiplier input, Save/Revert, row selection, the slider handles and the Sweep checkbox. |
| **`/reserves`** | category cache, `reserve_*`, app settings | weights, monthly $, hidden, ordering (DB only) | Retirement summary (reads the cache for a non-hidden category named "Retirement") + Emergency planner: splits the Emergency balance across Bills/Funds/Subscriptions/Spending by editable priority bars (independent "% funded of own target" per row with a pool ceiling). `reservesMonthsFactor` (default 6) scales the target. Pure planning — never writes YNAB. Allocation lives in `reserves/_lib/plan-list.ts`, one ordered pass per level. `priority-pie.tsx` survives only to export `paletteColor`. Edit Mode gates the months-factor input, drag-reorder and the weight/monthly-$ inputs. |
| **`/exchange`** | `fundExchange.board.get` (assembled), categories | groups/categories/items/shared funds | Wishlist with *purchasing power*; see §10. |
| **`/investments`** | schwab cache, token status | connect/refresh via the settings menu | Gated on Schwab being configured/connected; see §11. |
| **`/mortgage`** | `mortgage.settings.get` only (market rates are **Home-only**) | Save (all 14 fields) | Amortization with extra payments and a payoff-target solver (the extra $/month needed to finish in N years). Save persists every field, including the what-if extra payment and target years; the form hydrates once and never autosaves. P&I is re-derived from balance, rate and remaining term. PMI never reduces principal and ends when the post-payment balance ÷ the *original loan amount* (not home value) falls to the threshold. Also feeds Home's card and linked Debt balances. |
| **`/planning`** (dev menu) | Debt tab: `debt`, liability accounts in the transaction cache, mortgage settings. Savings tab: nothing | Debt CRUD (DB only) | Two tabs chosen by the URL hash. **Savings** = a static account-type reference plus a client-side growth calculator (no cache, no DB). **Debt** = a debt list with a Focus button, a per-debt payoff widget and the multi-debt snowball/avalanche planner. The old `/debt` and `/savings` routes only redirect here (`#debt`, `#savings`). |
| **`/guide`** (dev menu) | none | none | Static plain-language description of each page. |
| **`/test`** (dev menu) | transaction cache | **real** writes: $1 RTA→Misc and Funds>Personal goal | Internal proof-of-life tool; deliberately outside the firewall. Also has a client-only fake transaction injector. |
| `/special-finances`, `/debt`, `/savings` | — | — | Redirect-only stubs (to `/schedule`, `/planning#debt`, `/planning#savings`). |

**Nav policy.** Every new page must be added to `NAV_LINKS` or the "Development"
dropdown (`DEV_NAV_LINKS`) in `top-nav.tsx`. Never add or promote pages
speculatively. Today `NAV_LINKS` is Transactions, Distribution, Schedule, Budget,
Reserves, Investments, Mortgage and Exchange (Home is the brand link), and the
Development dropdown holds Planning, Test and Guide.

**Edit Mode** is one app-wide flag (`EditModeProvider`, `localStorage`
`coinsorter:edit-mode`), toggled in the settings menu, and it gates far more than
layout tweaks: most editing and destructive controls need it. It is **not** a safety
switch (the Distribute buttons work with it off; Local Testing is what stops real
writes).
- **Distribution:** Add Rule, rule edit/delete and the active toggle (hidden entirely
  when off), match delete, log Reverse/Delete, the Transfer/Sweep Enabled switches
  and Manually Trigger, the wiring diagrams and the schedule and scalar editors.
- **Budget:** multiplier input, Save/Revert, selection, slider handles, Sweep checkbox.
- **Reserves:** months-factor input, drag-reorder, weight and monthly-$ inputs.
- **Exchange:** drag-reorder, every Delete button, item up/down (only in the default
  priority-ascending sort), the Priority table's Order column and shared-fund Edit.
  Not gated: the + Add Group/Category/Item buttons, selection checkboxes and filters.
- **Schedule:** inline Target editing and hide/unhide.

If a control seems to be missing, check Edit Mode first.

**Settings menu** is the single home for every action that costs an API call or
changes global state: Local Testing; YNAB refresh (categories, transactions),
auto-refresh toggle; Month History refresh + months-back; Check Rules + check
schedule; Schwab connect/reconnect/refresh (including the OAuth-callback banner
that auto-opens the menu); Edit Mode; theme; the calls-this-hour gauge. Pages only
read, and their empty states say "use the settings menu (top right)".

---

## 10. Exchange: a purchasing-power engine

A wishlist board — groups → categories → items — plus **shared funds** that pay for
them. It's a port of the WishingWell_v2 "fund counter" and is the most math-heavy
part of the app.

- **Shared funds are sourced from YNAB.** `syncSharedFundsFromYnab()` (run at the top
  of `getBoardData()`) mirrors the categories of the YNAB group literally named
  **"Savings"** into `shared_fund` rows. So moving real budgeted money changes what
  the wishlist can afford. The sync is destructive: a fund whose YNAB category is
  hidden or missing is **deleted** and stripped from every item's allocation splits,
  so renaming the YNAB "Savings" group would wipe every fund and allocation. Saving
  a fund as Apply-to-All nulls its scope and limits, and the router has no
  shared-fund create/delete (the sync is the only source). (The constant is called
  `FUNDS_GROUP_NAME` but its value is "Savings" — a legacy name.)
- **Scope and limits.** A fund can `applyToAll` or target specific
  `groupIds`/`categoryIds`, and can *dedicate* a slice to a group/category as a
  fixed amount or a percent (`FundLimit`). The part not dedicated flows in full to
  every non-dedicated entity in scope.
- **Item-level dedicated money.** Each item has `dedicatedFundsMilliunits` /
  per-fund `dedicatedFundSplits`; a fund's "allocated" = its dedicated slices + what
  items drain from it.
- **Purchasing power.** Three independent what-ifs, each a greedy "skip but keep
  going" allocation, produce three counts per category/group: most-expensive-first,
  max-items (cheapest-first), and **priority** (global `priorityRank`). The per-
  category version (`summarizePurchasingPower`) runs each against a static pool.
  The board uses the **cross-category ledger** (`summarizePurchasingPowerLedger`)
  because a shared fund can only be spent once: it flattens every category's
  purchasable *units* into one list, **sorts that list globally** by the active
  filter (display order only seeds the array), and walks it. Each of the three
  filters starts with a fresh ledger. A unit's shortfall is drawn from the shared
  funds in `sharedFunds` array order, and a unit whose shortfall exceeds the
  combined available pool is skipped while the walk continues. Each fund's
  contribution is **capped twice**: by that category's per-fund ceiling (limit, scope
  or `fundRemaining`, minus what the category already used) and by the fund's global
  remainder (`amount − item drains`). Ties on price break on `priorityRank`;
  unpriced items are skipped.
- **Pool formula** (per category): `max(0, dedicated + nonDedicated − itemDedicated)`.
  **Limit precedence:** a category limit beats a group limit beats `fundRemaining`;
  limits clamp to the fund's amount; `applyToAll` ignores limits.
- **Bundle** = one unit: price is the sum of its items (null counts 0), dedicated
  funds are summed, rank is the lowest `priorityRank`, a hit adds the number of
  items to the count, an empty bundle is skipped, and `oneItem` is ignored.
- **Category modes.** `oneItem` ("pick one"): items are alternatives, only one is ever
  purchasable, the category's value is its most expensive item, and items' dedicated
  funds are pooled. `bundle` (all or nothing): the items are bought together.
  `selectedForPurchase` is deliberately unaffected by these.
- **`computeItemFundDraws`** gives each item its partial (not all-or-nothing) draw
  for the fund bars. Every item draws against the same static pool that is never
  decremented, so draws can sum to more than the pool — intentional, for display.
- The board is **one assembled view-model query**, and every Exchange mutation
  invalidates only `fundExchange.board.get`. Two other things invalidate it too:
  `SharedFundsPanel` watching the category cache's `dataUpdatedAt` (the refresh
  button lives in another component), and the settings menu's hourly auto-refresh.
- **Selection and filters.** The purchasing-power capsules (global, per group, per
  category) don't just dim items: they **persist** `selectedForPurchase` for every
  in-scope item through `purchaseList.applyFilterSelection`. Home's capsule links
  (`/exchange?filter=mostExpensive|maxItems|priority`) fire the global click once
  when the board loads, so merely following one rewrites the saved purchase list.
  Toggling **Priority Mode** (a flat all-items table ordered by global
  `priorityRank`) clears the selection; in Edit Mode it adds up/down
  (`items.moveGlobal` swaps with the neighbour) and a typed position
  (`items.reorder`, whole board).
- **Items.** `items.update` is a **full replace**: any field the caller omits
  (`notes`, `productUrl`, allocations) is written as null. `dedicatedFundsMilliunits`
  is derived server-side from the per-fund splits, and the item form only lists
  funds that actually reach the item's category. Images are URL-only (hotlinked, no
  upload).
- Item import: the item form calls `/api/scrape?url=` (server-side fetch +
  `scrapeHtml`, `CoinSorterBot/1.0` user agent, follows redirects, 502 on failure)
  to pull a title, description, price and image from a product page (JSON-LD
  `Product` first, then Open Graph/meta fallbacks); the form then **overwrites** any
  existing name, notes, price and image with whatever was found. It only checks for
  http/https — there's **no SSRF/private-IP guard**, which is fine behind the
  password gate for one user but worth knowing if `SITE_PASSWORD` is ever left unset
  on a public deploy.
- Drag-reorder uses `useReorderableList` (press-and-hold; it also drives Reserves'
  priority bars). Positions re-seed when the id *sequence* changes, but every render
  re-maps `order` onto the latest items by id, so rendering `reorder.order` directly
  is safe. An older note claiming it showed stale values is obsolete.

---

## 11. Schwab, mortgage rates, debt, savings

- **Schwab** needs real OAuth2 (30-minute access token, 7-day refresh token), so
  you'll need to hit *Reconnect* about weekly — inherent to Schwab, not a bug.
  `getAuthorizationUrl` → browser consent → `/api/schwab/callback` (carved out of
  the password gate because Schwab's redirect carries no cookie) →
  `completeSchwabAuthorization(code)` stores `schwab_tokens` (one row, updated in
  place; token requests are Basic-auth POSTs). Thereafter `getValidAccessToken()`
  returns null if never connected, refreshes when the access token is within 60 s
  of expiry, and throws `SchwabReauthRequiredError` if the refresh token expired or
  the Schwab env vars are missing; `refreshPortfolio()`
  writes the cache. Local dev needs HTTPS on literal `127.0.0.1:3000` (Schwab
  rejects `localhost`/plain HTTP), which is why `pnpm dev` uses
  `--experimental-https` with generated certs. The client is **read-only** (accounts,
  positions, quotes — no orders). `/accounts` positions were diffed against a live
  account; its day P/L fields read implausible, so `refreshPortfolio()` fetches
  accounts then quotes and recomputes day P/L from the quotes. Only `/quotes` itself
  is still unverified. Cost basis is derived (market value − long open P/L) and the
  day-% figure excludes cash.
- **Market rates.** `market-rates.ts` reads FRED's keyless `fredgraph.csv` for
  `MORTGAGE30US` (weekly) and `DPRIME` (daily); 6-hour in-process cache (the clock
  only starts when *both* series fetch, so a partial failure retries next request)
  with per-series last-good fallback, a 10 s timeout and only the last 45 days
  downloaded; HELOC estimate = prime + a code constant
  (`HELOC_MARGIN_PERCENT`, 0.5). No DB table — the "never poll" rule is about YNAB.
  Only the Home page's Mortgage card reads this query; `/mortgage` doesn't.
- **Debt.** `debt` rows hold the editable fields; only the **balance** may be
  live-linked (`source`: `manual | ynab_account | mortgage`).
  `resolveLiveBalance()` reads the cached YNAB account or
  `mortgage_settings.currentBalance`. YNAB reports liabilities as **negative**, so
  the balance is negated (a regression here shows up as a negative card balance);
  `listImportCandidates()` limits the picker to real liability account types.
  `manualBalance` is the fallback shown with a warning badge if a linked source
  disappears. The multi-debt planner pays every minimum, then sends the extra budget
  to the top-priority debt (avalanche = highest APR, snowball = lowest balance).
  Priority is fixed once from the starting balances and APRs. Overshoot in the month
  a debt is cleared rolls to the next debt **that same month**, while a cleared
  debt's full minimum joins the pool from the *following* month; a debt that starts
  at $0 contributes its minimum from month 1. A payment below the monthly interest
  makes a balance grow, and `neverPaysOff` is set after 1,200 months.
- **Mortgage page.** One persisted settings row (`mortgage_settings`, 14 fields)
  edited in a form that loads once and saves only on the Save button. Scheduled P&I is
  re-derived from balance, rate and remaining term; extra monthly payments and a
  target payoff in years are what-if inputs, and the solver returns the extra $/month
  that hits the target. PMI never reduces principal; it ends when the post-payment
  balance ÷ the original loan amount falls to the threshold.
- **Savings** (a tab on `/planning`) is standalone math (`calculateFutureValue` closed-form FV with
  expense-ratio-adjusted rate; mixed contribution/compounding frequencies are
  prorated, inflation deflated after the fact) plus a static account-type
  reference. It touches no cache or DB.

---

## 12. The mobile app

`apps/expo` (Expo Router, NativeWind v5, `minSdkVersion 29`) is a second client of
the *same* tRPC API:

- **Tabs:** Home, Transactions, Exchange, Distribution, Schedule, Budget, Reserves,
  plus exchange add / item-edit stacks. Home groups cards into collapsible tab
  groups. **Only the Exchange tab and its add/edit screens change data**
  (`setSelectedForPurchase`, `purchaseList.applyFilterSelection`,
  `items.create/update/delete`); tapping an item opens a read-only detail screen.
  Every other tab is query-only, except that each tab header carries a **Sync
  button** that runs the live-YNAB `distribution.categories.refresh` and
  `ynab.transactions.refresh` mutations. Per tab: Home reads transactions, portfolio,
  the exchange board, categories, sweep wires and mortgage settings (no market-rate
  rows); Transactions reads the transaction list and assignment log; Distribution
  reads the three history logs (its rules and settings queries only feed "Upcoming"
  cards, with the cron hour hard-coded to 14 UTC); Schedule, Budget and Reserves read
  the category cache plus their config and **cannot edit** (Budget has no pies,
  sliders or Save; Reserves has no Retirement summary). `reserves-plan.ts` and
  `goal-schedule.ts` are mobile ports of the web's allocation and goal math.
- **Sync.** `useYnabAutoRefresh()` calls `ynab.refreshIfDue` on mount, hourly, and
  on app resume (`AppState`), invalidating all queries if the server refreshed. The
  server applies the same shared throttle and rate-limit guard as the web. The header
  Sync button is the manual equivalent, but it forces a live refresh.
- **`ExchangeWidget`** (Android home screen, `react-native-android-widget`) is wired
  to live data: it fetches the board, caches it and the item thumbnails on-device,
  redraws from cache for taps, and pushes selection changes back (optimistic local
  apply, then `items.setSelectedForPurchase`, or `purchaseList.applyFilterSelection`
  for filter and Clear taps). Only the add/edit/delete screens call
  `refreshExchangeWidget`, so checkbox selections made inside the app's Exchange tab
  don't redraw the widget. It runs the renderer outside React, so the
  file opts out of the React Compiler (`"use no memo"`). **`PaycheckWidget`** is
  *deliberately unregistered*: `app.config.ts` registers only `ExchangeWidget` and
  `widget-task-handler.ts` returns early for any other widget name; the file remains
  on disk as an unused placeholder.
- **Auth.** The tRPC client (and the widget's own client) sends the site cookie
  `coinsorter_site_auth` built from `EXPO_PUBLIC_SITE_AUTH_TOKEN` when that env var
  is set (a precomputed dev bypass in `apps/expo/.env`). With no token, a gated
  deployment returns 401. There is no login screen.
- **Known gaps.** The quick-edit screen sends only name, price and image, and
  `items.update` is a full replace, so editing on the phone **nulls the item's notes,
  product URL and allocations**. There's no offline mode or query persister, and most
  screens test `isError` first, so a failed refetch can replace loaded data with an
  error state (a code reading, not run). Theming follows the OS and the header toggle
  isn't persisted. Dark mode needs *both* `Appearance.setColorScheme` and
  `react-native-css`'s own `colorScheme.set`; and `className` is inert on
  non-`react-native` components (hence `ScreenContainer`). Device testing needs
  `adb reverse` for both 8081 (Metro) and 3000 (API). No EAS build yet — Dev Client
  via `expo run:android`.

---

## 13. Data model by lifecycle

| Kind | Tables | Rule |
| --- | --- | --- |
| **Config** (edit/delete freely) | `paycheck_rule`, `transfer_rule`, `reservoir_rule`, `savings_sweep_rule`, `sweep_settings`, `check_settings`, `reservoir_check_settings`, `app_settings`, `mortgage_settings`, `debt`, `reserve_group_weight`, `reserve_category_config`, `schedule_hidden_category`, `fund_group/category/item`, `shared_fund` | Nothing here may block on history |
| **Cache** (only `refresh*` overwrites) | `ynab_category_cache`, `ynab_transaction_cache`, `ynab_category_month_history_cache`, `schwab_portfolio_cache`; plus `schwab_tokens`, `ynab_api_call_log` | Singletons (except the log) |
| **History** (guarded) | `paycheck_rule_match`, `distribution_history`+`_split`, `direct_distribution`+`_split`, `transfer_history`, `sweep_history` | Rows snapshot names/balances so they outlive their rules and categories |
| **Simulation** | `local_testing_category_goal_override` | Deleted when Local Testing goes off |
| **Reserved** | `distribution_rule_config` | Placeholder for the deferred "allocation semantics" decision — leave it |

Status vocabulary shared (loosely) by the four history tables: `previewed → applying →
applied | failed → reversed | reverse_failed`. Distributions also have `draft`
(the column default) and direct distributions `pending`; transfer and sweep default
to `previewed`. `PaycheckRuleMatch`'s `distributing` value is reserved and never set.
`distribution_history.paycheckRuleMatchId` is a plain FK; split rows cascade-delete
with their parent. Distribution and direct distribution use real child rows per split;
transfer and sweep store splits as jsonb (`TransferSplit`, `SweepSplit`).
`PaycheckRuleMatch` has its own flow: `matched → previewed | distributing →
distributed | error`.
