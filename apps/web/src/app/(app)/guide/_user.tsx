"use client";

import type { Topic } from "./_layout";
import { MoneyFlow } from "./_flow";
import { Figure, TopicLayout } from "./_layout";
import {
  MockBadge,
  MockBudgetBars,
  MockDistributionPage,
  MockGearMenu,
  MockLogEntry,
  MockMatch,
  MockNav,
  MockRuleForm,
  MockSplitForm,
  MockSweepSplit,
  MockSwitchPair,
  MockWiring,
  Thumb,
} from "./_mock";
import {
  card,
  Careful,
  Code,
  Feature,
  GuideSection,
  Rows,
  SimpleTable,
  Steps,
  Tip,
} from "./_ui";

export const USING_TOPICS: Topic[] = [
  { id: "u1", label: "Start here", icon: "flag" },
  { id: "u2", label: "Finding your way", icon: "compass" },
  { id: "u5", label: "Keeping numbers fresh", icon: "refresh" },
  { id: "u11", label: "Budget page", icon: "chart" },
  { id: "u12", label: "Schedule & Reserves", icon: "calendar" },
  { id: "u13", label: "Exchange wishlist", icon: "wallet" },
  { id: "u14", label: "Planning & investing", icon: "target" },
  { id: "u15", label: "If something looks wrong", icon: "help" },
];

export const EDIT_TOPICS: Topic[] = [
  { id: "e1", label: "What is Edit Mode?", icon: "pencil" },
  { id: "e2", label: "What changes on each page", icon: "layers" },
  { id: "e3", label: "The gear menu", icon: "gear" },
  { id: "e4", label: "Safe mode", icon: "shield" },
];

export const DISTRIBUTION_TOPICS: Topic[] = [
  { id: "p1", label: "The page at a glance", icon: "home" },
  { id: "p2", label: "Set up a paycheck rule", icon: "list" },
  { id: "p3", label: "Paycheck matches", icon: "inbox" },
  { id: "p4", label: "Split a paycheck", icon: "split" },
  { id: "p5", label: "Funds Day", icon: "arrows" },
  { id: "p6", label: "Sweep", icon: "sprout" },
  { id: "p7", label: "The log & undo", icon: "undo" },
];

const START_CARDS: [
  string,
  string,
  string,
  Parameters<typeof Thumb>[0]["kind"],
][] = [
  [
    "u2",
    "Find your way around",
    "The top bar and what each page is for.",
    "nav",
  ],
  [
    "e3",
    "Use the gear menu",
    "Refresh data, switch safe mode on, check for paychecks.",
    "gear",
  ],
  [
    "p2",
    "Set up a paycheck rule",
    "Teach CoinSorter what your paycheck looks like.",
    "rule",
  ],
  ["p4", "Split a paycheck", "Decide where each dollar goes.", "split"],
  ["p5", "Funds Day", "Top up spending categories on a schedule.", "funds"],
  [
    "p6",
    "Sweep leftovers",
    "Move what is left over into savings and reserves.",
    "sweep",
  ],
  ["p7", "Undo a mistake", "Every move is logged and can be reversed.", "undo"],
  [
    "u11",
    "Set your budget",
    "Adjust spending goals and the safety buffer.",
    "budget",
  ],
];

export function OverviewTab() {
  return (
    <GuideSection
      id="overview"
      title="Welcome to CoinSorter"
      subtitle="CoinSorter works alongside your YNAB budget. It notices your paycheck, helps you divide it into categories, tops up your spending money on a schedule, and moves leftovers into savings. Every move is logged and can be undone."
    >
      <div className="flex flex-col gap-3">
        <h3 className="font-semibold">Where do you want to start?</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {START_CARDS.map(([id, title, blurb, kind]) => (
            <a
              key={id}
              href={`#${id}`}
              className={`${card} hover:border-primary flex flex-col gap-2 p-3 transition-colors`}
            >
              <div className="bg-muted/50 rounded-lg p-2">
                <Thumb kind={kind} />
              </div>
              <span className="text-sm font-semibold">{title}</span>
              <span className="text-muted-foreground text-xs">{blurb}</span>
            </a>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <h3 className="font-semibold">How your money moves</h3>
        <div className={`${card} flex flex-col gap-4`}>
          <MoneyFlow />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className={`${card} flex flex-col gap-1`}>
          <strong className="text-sm">You stay in charge</strong>
          <p className="text-muted-foreground text-sm">
            Finding a paycheck can happen by itself, but splitting it always
            needs your click. Funds Day and Sweep can run on their own each day,
            but only if you switch them on and pick a day.
          </p>
        </div>
        <div className={`${card} flex flex-col gap-1`}>
          <strong className="text-sm">A safe way to practise</strong>
          <p className="text-muted-foreground text-sm">
            Safe mode (Local Testing) lets you try everything without touching
            YNAB. Look for the amber badge in the top bar. See the{" "}
            <a href="#e4" className="underline">
              Edit menu
            </a>{" "}
            tab.
          </p>
        </div>
        <div className={`${card} flex flex-col gap-1`}>
          <strong className="text-sm">Your transactions stay untouched</strong>
          <p className="text-muted-foreground text-sm">
            CoinSorter never edits or deletes your YNAB transactions. It only
            changes how much is assigned to categories, and the goal amounts you
            save from the Budget and Schedule pages.
          </p>
        </div>
      </div>
    </GuideSection>
  );
}

export function UsingTab({
  active,
  onSelect,
}: {
  active: string;
  onSelect: (id: string) => void;
}) {
  return (
    <GuideSection
      id="using"
      title="Using the app"
      subtitle="Everyday tasks in plain language. Pick a topic on the left."
    >
      <TopicLayout
        topics={USING_TOPICS}
        active={active}
        onSelect={onSelect}
        label="Using the app topics"
      >
        <Feature id="u1" name="Start here">
          <p className="text-sm">
            CoinSorter is a companion to your YNAB budget. It also has a few
            planning tools (mortgage, debt, savings, a wishlist).
          </p>
          <p className="text-sm font-semibold">
            Three things worth knowing before you click anything
          </p>
          <Steps
            items={[
              <>
                <strong>The numbers on screen are a saved copy of YNAB,</strong>{" "}
                not live. Use <em>Refresh</em> in the gear menu to update them.
              </>,
              <>
                <strong>Some buttons change your real YNAB budget.</strong>{" "}
                Unless safe mode is on, money really moves. Those buttons ask
                you to confirm first.
              </>,
              <>
                <strong>Almost everything can be undone.</strong> Each move is
                written to a log with a Reverse button.
              </>,
            ]}
          />
          <Tip>
            New here? Turn on safe mode (gear menu → Local Testing), then try a
            paycheck split from the Distribution tab. Nothing touches YNAB until
            you turn safe mode off.
          </Tip>
        </Feature>

        <Feature id="u2" name="Finding your way around">
          <Figure caption="Illustration of the top bar with safe mode switched on.">
            <MockNav active="Distribution" badge />
          </Figure>
          <SimpleTable
            head={["Page", "Use it to…"]}
            rows={[
              [
                "Home",
                "See your whole budget at a glance and jump into any group.",
              ],
              [
                "Transactions",
                "Search your YNAB transactions and the moves CoinSorter has made.",
              ],
              [
                "Distribution",
                "Set up paycheck rules, split paychecks, and run Funds Day and Sweep.",
              ],
              [
                "Schedule",
                "See what your bills, subscriptions and other goals cost per week, month and year.",
              ],
              [
                "Reserves",
                "Plan your emergency cushion and check retirement progress.",
              ],
              ["Budget", "Set spending targets and link Funds to Spending."],
              ["Investments", "View your Schwab accounts and positions."],
              ["Mortgage", "Model payoff, extra payments and PMI."],
              [
                "Exchange",
                "Keep a wishlist and see what your savings can buy.",
              ],
              [
                "Development → Planning",
                "Savings growth calculator and the debt-payoff planner.",
              ],
              ["Development → Guide", "This guide."],
            ]}
          />
        </Feature>

        <Feature id="u5" name="Keeping numbers fresh">
          <Steps
            items={[
              "Open the gear menu and press Refresh under YNAB.",
              "Wait for the button to say Refresh again. The 'updated' times underneath show when each set of data was last pulled.",
              "Do this before splitting a paycheck, running Funds Day or Sweep by hand, or when a balance looks old.",
            ]}
          />
          <Tip>
            The app also refreshes by itself about once an hour while you use
            it, if the tick box is on. After the app makes a real change in
            YNAB, the on-screen balances stay old until the next refresh, so
            refresh after big moves.
          </Tip>
        </Feature>

        <Feature id="u11" name="Budget page: targets and the multiplier">
          <Figure caption="Illustration of the Budget page.">
            <MockBudgetBars />
          </Figure>
          <Steps
            items={[
              "Open Budget. The Spending Budget chart shows each Spending category's monthly goal.",
              "Change a category's amount to try a what-if. The page shows the effect on totals before anything is saved.",
              "Use the 'Revert to original goal' control to undo a single what-if, or Revert All.",
              <>
                Type an <strong>Overage Multiplier</strong> to add a safety
                buffer to the Funds that feed your spending (1.15 = 15% extra).
              </>,
              <>
                Press Save. A window lists every goal that will change in YNAB.{" "}
                <strong>Confirming changes your real YNAB goals</strong> (unless
                safe mode is on).
              </>,
            ]}
          />
          <Tip>
            What-if changes are only remembered until you reload the page. Saved
            goals and the multiplier are kept.
          </Tip>
        </Feature>

        <Feature id="u12" name="Schedule and Reserves">
          <p className="text-sm font-semibold">Schedule</p>
          <Steps
            items={[
              "Pick All or one section: Credit Cards, Bills, Subscriptions, Provisions, Reserves, Funds.",
              "Read each row's target, how often it repeats, and what it costs per week, month and year. Totals are at the bottom.",
              "To change a target, turn on Edit Mode and type in the Target cell. It saves when you click away and updates your real YNAB goal.",
              "Use the eye icon (Edit Mode) to hide rows you do not care about here. This only hides them in CoinSorter.",
            ]}
          />
          <p className="text-sm font-semibold">Reserves</p>
          <Steps
            items={[
              "Retirement shows its balance and progress against its target.",
              "Emergency compares your Emergency balance with a target built from your monthly costs. 'Coverage' is the percentage covered.",
              "In Edit Mode, set the number of months (6 by default) and each category's monthly amount.",
              "Drag the bars to say how much of each target you intend to fund. Order shows priority: higher rows get first claim on the balance, and a row cannot go past what is left.",
            ]}
          />
          <Tip>
            Reserves is a planning screen. Nothing you do there changes YNAB.
          </Tip>
        </Feature>

        <Feature id="u13" name="Exchange (wishlist)">
          <Steps
            items={[
              "Your Savings categories in YNAB appear as funds with their balances. Refresh to update them.",
              "Make groups and categories to organise what you want, then press New Item in a category.",
              "Fill in Name, Price, Category and optionally a Product URL (the app can pull the picture and title) and any Allocated Funds you want to set aside for that item.",
              "Choose how to see what you can afford: Most Expensive (biggest items first), Max Items (cheapest first, to fit the most) or Priority (your own order).",
              "A Fully Funded badge means your money covers the whole price. Tick the purchase box on items you plan to buy to see the remaining total.",
              "In Edit Mode you can drag to reorder and edit groups, categories and items.",
            ]}
          />
          <Tip>
            Exchange never changes YNAB. On your phone, the Android widget shows
            the same wishlist.
          </Tip>
        </Feature>

        <Feature id="u14" name="Planning & investing">
          <SimpleTable
            head={["Page", "How to use it"]}
            rows={[
              [
                "Mortgage",
                "Fill in home price, balance, interest rate, remaining term, extra monthly payment, PMI and property tax / insurance. The chart and summary show your payoff date and total interest. 'Or target a payoff time' tells you the extra payment you would need. It remembers your numbers.",
              ],
              [
                "Planning → Savings",
                "A calculator: enter a starting amount, regular contributions, the rate, how long, and how often it compounds. It shows the future value with optional inflation and fees. An account-types guide sits above it.",
              ],
              [
                "Planning → Debt",
                "Press Add Debt and enter name, balance, interest rate and minimum payment. Pick a debt to see its payoff chart, then try an extra monthly amount. The planner at the bottom compares paying the highest-interest debt first (avalanche) with the smallest first (snowball). A warning appears if a payment does not even cover the interest.",
              ],
              [
                "Investments",
                "Connect Schwab from the gear menu (you approve access on Schwab's site), then press Refresh positions. Reconnect about once a week when the connection expires.",
              ],
              [
                "Transactions",
                "Filter by account, category, status and dates, or search. Rows with the swap icon are CoinSorter's own moves; use 'hide assignments' to show only YNAB's.",
              ],
              [
                "Home",
                "Click a group to expand its categories; click an Activity figure to see the transactions behind it. Ready to Assign has a Distribute shortcut for your latest unassigned deposit.",
              ],
            ]}
          />
          <Tip>
            Planning lives under the Development menu in the top bar and has two
            tabs: Savings and Debt.
          </Tip>
        </Feature>

        <Feature id="u15" name="If something looks wrong">
          <SimpleTable
            head={["What you see", "What to try"]}
            rows={[
              ["Balances or goals look old", "Gear menu → Refresh under YNAB."],
              [
                "'No cached data yet'",
                "Press Refresh. The app has not pulled anything from YNAB yet.",
              ],
              [
                "A paycheck is not showing up",
                "Check the rule is Enabled and the payee, memo and day settings fit the deposit. Press Check Rules. Make sure the deposit has no memo if the rule's memo is blank.",
              ],
              [
                "The Distribute button is greyed out",
                "Enter at least one amount and make sure Still Available is not negative.",
              ],
              [
                "Can't delete a paycheck",
                "It has been distributed. Reverse the distribution first.",
              ],
              [
                "Sweep says a Reserves category was not found",
                "Your YNAB needs a group named Reserves with categories named Emergency and Retirement. Refresh, or rename them in YNAB.",
              ],
              [
                "Nothing happens on the scheduled day",
                "The rule or Sweep needs Enabled on, a day set, and (for Funds Day) linked categories. Paycheck auto-check also needs 'Automatic check' ticked.",
              ],
              [
                "Schwab asks to reconnect",
                "Gear menu → Schwab → Reconnect. This is normal about weekly.",
              ],
              [
                "The call counter is red",
                "You are close to YNAB's hourly limit. Wait a bit before refreshing.",
              ],
              [
                "I did something by mistake",
                "Find the entry in the log and press Reverse (see the Distribution tab).",
              ],
            ]}
          />
        </Feature>
      </TopicLayout>
    </GuideSection>
  );
}

export function EditMenuTab({
  active,
  onSelect,
}: {
  active: string;
  onSelect: (id: string) => void;
}) {
  return (
    <GuideSection
      id="edit-menu"
      title="Edit menu"
      subtitle="Edit Mode and the gear menu in the top-right corner: where you refresh data, switch on safe mode and reveal editing tools."
    >
      <TopicLayout
        topics={EDIT_TOPICS}
        active={active}
        onSelect={onSelect}
        label="Edit menu topics"
      >
        <Feature id="e1" name="What is Edit Mode?">
          <p className="text-sm">
            Edit Mode is a switch that shows extra editing tools. With it off,
            pages are clean and read-only. With it on, you can type new targets,
            hide rows, reorder lists and change schedules.
          </p>
          <Figure caption="Illustration of the same row with Edit Mode off and on.">
            <MockSwitchPair />
          </Figure>
          <Steps
            items={[
              "Click the gear icon in the top-right corner.",
              "Turn on the Edit Mode switch.",
              "Make your changes on the page. Turn the switch off when you are done.",
            ]}
          />
          <Rows
            rows={[
              [
                "Remembered?",
                "Yes, but only in the browser you used. Your phone or another computer starts with it off.",
              ],
              [
                "Does it change data by itself?",
                "No. It only shows controls. The controls you then use may save changes.",
              ],
            ]}
          />
          <Careful>
            Typing a new Target on the Schedule page changes your real YNAB goal
            (unless safe mode is on). Edit Mode shows controls; it is not a
            safety switch.
          </Careful>
        </Feature>

        <Feature id="e2" name="What changes on each page">
          <SimpleTable
            head={["Page", "With Edit Mode on you can…", "Saved where"]}
            rows={[
              [
                "Schedule",
                "Type a new Target for a category. Hide rows you do not want to see (an eye icon).",
                "Target: your YNAB goal. Hiding: only in CoinSorter.",
              ],
              [
                "Distribution → Funds Day",
                "Pick weekly or monthly and the day, link Spending categories to Funds categories, change the multipliers.",
                "CoinSorter",
              ],
              [
                "Distribution → Sweep",
                "Pick the schedule and link Spending categories to Savings categories.",
                "CoinSorter",
              ],
              [
                "Reserves",
                "Change the number of months, type each category's monthly amount, drag bars to set priority, hide rows.",
                "CoinSorter (never YNAB)",
              ],
              [
                "Exchange",
                "Drag to reorder groups, categories and items, and use the edit buttons.",
                "CoinSorter",
              ],
              ["Top bar", "Nothing. Reordering the top bar was removed.", "—"],
            ]}
          />
        </Feature>

        <Feature id="e3" name="The gear menu">
          <p className="text-sm">
            Everything that talks to YNAB or Schwab lives here. Pages never
            fetch on their own.
          </p>
          <Figure caption="Illustration of the gear menu. The numbers match the table below.">
            <MockGearMenu />
          </Figure>
          <SimpleTable
            head={["#", "Section", "What it is for"]}
            rows={[
              [
                "1",
                "YNAB calls",
                "A counter like 37 / 200. YNAB allows 200 requests an hour. It turns red near the limit; wait a while before refreshing again.",
              ],
              [
                "2",
                "Edit Mode",
                "Shows or hides the editing tools (see the first topic).",
              ],
              ["3", "Theme", "Light or dark."],
              ["4", "Local Testing", "Safe mode (see the last topic)."],
              [
                "5",
                "YNAB → Refresh",
                "Pulls your latest categories, balances and transactions. The tick box refreshes them automatically about once an hour.",
              ],
              [
                "6",
                "Month History → Refresh",
                "Pulls past months. Only needed for the Avg columns on Home. It uses several requests, so use it sparingly.",
              ],
              [
                "7",
                "Paycheck Rules → Check Rules",
                "Looks for new paychecks now. The tick box and schedule turn on automatic checking (off by default).",
              ],
              [
                "8",
                "Schwab",
                "Connect or reconnect your brokerage and refresh your positions.",
              ],
            ]}
          />
        </Feature>

        <Feature id="e4" name="Safe mode (Local Testing)">
          <Figure caption="Illustration of the amber badge that appears while safe mode is on.">
            <MockBadge />
          </Figure>
          <Rows
            rows={[
              [
                "What it does",
                "While it is on, CoinSorter pretends. Splitting a paycheck, Funds Day, Sweep and goal edits are recorded and the numbers on screen change, but nothing is sent to YNAB.",
              ],
              [
                "How to tell",
                "An amber 'Local Testing' badge in the top bar, and log entries marked 'Previewed (simulated)'.",
              ],
              ["Turn on / off", "Gear menu → Local Testing switch."],
              [
                "When you turn it off",
                "All the practice entries are deleted automatically and the screen goes back to your real YNAB numbers. Real entries are never touched.",
              ],
              [
                "When it is off",
                "The same buttons make real changes in YNAB. This is how the app starts.",
              ],
            ]}
          />
          <Careful>
            Check for the amber badge before you press Distribute, Manually
            Trigger or Reverse. No badge means real money moves.
          </Careful>
        </Feature>
      </TopicLayout>
    </GuideSection>
  );
}

export function DistributionTab({
  active,
  onSelect,
}: {
  active: string;
  onSelect: (id: string) => void;
}) {
  return (
    <GuideSection
      id="distribution"
      title="Distribution"
      subtitle="The page where paychecks get split, spending categories get topped up, and leftovers get swept into savings."
    >
      <TopicLayout
        topics={DISTRIBUTION_TOPICS}
        active={active}
        onSelect={onSelect}
        label="Distribution topics"
      >
        <Feature id="p1" name="The page at a glance">
          <Figure caption="Illustration of the Distribution page, top to bottom.">
            <MockDistributionPage />
          </Figure>
          <SimpleTable
            head={["#", "Section", "What it does"]}
            rows={[
              [
                "1",
                "Distribution Rules",
                "Your saved paycheck descriptions. New paychecks the app finds are listed under each rule, ready to split.",
              ],
              [
                "2",
                "Distribution Log",
                "A record of every split you have made, with a Reverse button.",
              ],
              [
                "3",
                "Funds Day Transfer",
                "Moves money from Funds categories into the Spending categories linked to them, on the day you pick.",
              ],
              [
                "4",
                "Sweep Budgets",
                "Takes what a Spending category holds above its goal and moves it to savings and reserves.",
              ],
            ]}
          />
          <Tip>
            If a category looks out of date, refresh from the gear menu first.
            This page works from the saved copy of YNAB.
          </Tip>
        </Feature>

        <Feature id="p2" name="Set up a paycheck rule">
          <Figure caption="Illustration of the Add Rule window.">
            <MockRuleForm />
          </Figure>
          <p className="text-sm">
            A rule teaches CoinSorter what your paycheck looks like in YNAB so
            it can spot it.
          </p>
          <Steps
            items={[
              "Go to Distribution and press Add Rule.",
              <>
                <strong>Rule name:</strong> anything you like, for example
                &ldquo;Main job&rdquo;.
              </>,
              <>
                <strong>YNAB payee name:</strong> the name on the deposit in
                YNAB. Use a star for the part that changes:{" "}
                <Code>Acme Payroll*</Code>.
              </>,
              <>
                <strong>Memo:</strong> leave blank to catch deposits you have
                not annotated. Use a star to require any memo.
              </>,
              <>
                <strong>Days of Month and Tolerance:</strong> the dates you are
                usually paid, such as <Code>1, 16</Code>, and how many days
                either side still count.
              </>,
              <>
                <strong>Look back:</strong> how far back to search (45 days is
                the default).
              </>,
              "Save. The rule appears in the list with an Enabled switch. Turn it off any time to pause it.",
              "To find paychecks, open the gear menu and press Check Rules. Matches appear under the rule.",
            ]}
          />
          <Tip>
            Want this hands-free? In the gear menu, tick Automatic check and
            pick how often. It is off by default.
          </Tip>
        </Feature>

        <Feature id="p3" name="Paycheck matches">
          <p className="text-sm">
            When the app finds a paycheck that fits a rule, it shows up under
            that rule as a match.
          </p>
          <Figure caption="Illustration of a match waiting to be split.">
            <MockMatch />
          </Figure>
          <SimpleTable
            head={["Status", "Meaning"]}
            rows={[
              [
                "matched",
                "Waiting for you. This is the only status with a Distribute button.",
              ],
              [
                "previewed",
                "You split it while safe mode was on. Nothing reached YNAB.",
              ],
              ["distributed", "You split it and YNAB was updated."],
              [
                "error",
                "The split stopped part-way. Open the log entry to see what went through.",
              ],
            ]}
          />
          <Rows
            rows={[
              [
                "Delete",
                "Removes a match you do not want. It is blocked if the match was already split, because that history proves money moved. Reverse the split first.",
              ],
              [
                "A rule is deleted",
                "Its matches stay and move to an 'Unassigned Matches' list at the bottom.",
              ],
              [
                "Match disappears",
                "If you later add a memo to the deposit in YNAB, and the rule needs a blank memo, the match drops off the list after the next refresh.",
              ],
            ]}
          />
        </Feature>

        <Feature id="p4" name="Split a paycheck">
          <Figure caption="Illustration of the split form: three totals at the top, shortcut buttons, then one card per group of categories.">
            <MockSplitForm />
          </Figure>
          <Steps
            items={[
              "On Distribution, find the match under its rule and press Distribute.",
              <>
                Read the three numbers at the top:{" "}
                <strong>Amount to Distribute</strong>, <strong>Assigned</strong>{" "}
                (what you have placed so far) and{" "}
                <strong>Still Available</strong>. Still Available is green at
                exactly zero and red if you have given out too much.
              </>,
              "Type a dollar amount into each category you want to fund. Categories are grouped in cards.",
              <>
                Use the shortcut buttons if you like:{" "}
                <strong>Weekly / Bi-Weekly / Monthly Goals</strong> fill every
                category from its goal (this replaces what you typed),{" "}
                <strong>Remaining Goal</strong> fills what is still needed to
                reach each goal, and <strong>Quick</strong> scales everything by
                a percent or adds an equal share of a dollar amount to every
                category.
              </>,
              <>
                Tidy up with <strong>Hide Unassigned</strong> (hides everything
                still at $0) and <strong>Show All</strong>. The eye icons hide
                single categories or whole cards; hidden ones count as $0.
              </>,
              "Press Distribute, review the list in the confirmation window, then Confirm & Distribute.",
            ]}
          />
          <Tip>
            You do not have to use the whole paycheck. You can only give out up
            to the amount, never more. To reuse a split next time, open the
            rule's <em>Template</em> button, set the amounts, and press Save
            Template. It pre-fills the form the next time you open it (you can
            still change anything).
          </Tip>
          <Careful>
            Once a paycheck is distributed it cannot be distributed again unless
            you reverse it. Do not also split the same deposit from Home's
            &ldquo;Ready to Assign&rdquo; button; the app does not stop you from
            doing both.
          </Careful>
          <p className="text-sm">
            <strong>For deposits with no rule</strong> (a gift, a refund): on
            Home or Transactions, look for a Distribute button next to an
            &ldquo;Inflow: Ready to Assign&rdquo; transaction that has no memo.
            It opens the same form, measured against your current Ready to
            Assign.
          </p>
        </Feature>

        <Feature id="p5" name="Funds Day (top up spending categories)">
          <Figure caption="Illustration of the Funds Day diagram: each Spending category is linked to the Funds category that pays for it.">
            <MockWiring />
          </Figure>
          <p className="text-sm">
            On a day you choose, money moves from each Funds category into the
            Spending categories linked to it.
          </p>
          <Steps
            items={[
              "Go to Distribution and scroll to Funds Day Transfer.",
              "Turn on Edit Mode (gear menu) to link categories: connect each Spending category to the Funds category that pays for it.",
              "Still in Edit Mode, set the schedule: weekly or monthly, and the day.",
              <>
                Set the <strong>Spending Multiplier</strong> (1 = exactly each
                category's goal, 1.10 = 10% extra). The{" "}
                <strong>Funds Multiplier</strong> next to it must stay at least
                0.10 higher.
              </>,
              "Check that the Enabled switch is on. Turn Edit Mode off when done.",
              <>
                Run it now with <strong>Manually Trigger</strong>, check the
                line-by-line list, and confirm. Otherwise it runs by itself once
                a day on the chosen day.
              </>,
            ]}
          />
          <Careful>
            The automatic run happens in the morning (US time) without you being
            in the app, and it moves real money unless safe mode is on. Refresh
            your numbers before the day if you want it to use current balances.
          </Careful>
        </Feature>

        <Feature id="p6" name="Sweep (move leftovers to savings)">
          <Figure caption="Illustration of one sweep: the amount above the goal is split 80 / 10 / 10.">
            <MockSweepSplit />
          </Figure>
          <p className="text-sm">
            Sweep takes whatever a Spending category has above its goal and
            moves it on: 80% to the Savings category you chose and 10% each to
            Emergency and Retirement.
          </p>
          <Steps
            items={[
              <>
                On <strong>Budget</strong>, tick the <em>Sweep</em> box for each
                Spending category you want included.
              </>,
              "On Distribution → Sweep Budgets, turn on Edit Mode and connect each of those categories to a Savings category.",
              "Pick weekly or monthly and the day. (Biweekly can only be run by hand.)",
              "Make sure the Enabled switch is on.",
              "Press Manually Trigger to run it now. The confirmation shows exactly how much goes to Savings and to Reserves for each category.",
            ]}
          />
          <Careful>
            A category with no goal counts as having a goal of $0, so its whole
            balance would be swept. Only tick Sweep for categories that have a
            goal.
          </Careful>
        </Feature>

        <Feature id="p7" name="The log, and undoing a mistake">
          <Figure caption="Illustration of one log entry: what each category had before, what was added, and what it has after.">
            <MockLogEntry />
          </Figure>
          <p className="text-sm">
            Every split, Funds Day and Sweep is listed with its before / change
            / after amounts. On Distribution, the Distribution Log is at the
            bottom of the rules card; Funds Day and Sweep have their own history
            lists inside their sections.
          </p>
          <SimpleTable
            head={["If the entry says…", "You will see", "What it does"]}
            rows={[
              [
                "Previewed (simulated)",
                "Reverse & Delete",
                "Removes the practice entry. YNAB was never touched.",
              ],
              [
                "Applied",
                "Reverse",
                "Makes the opposite change in your real YNAB budget and keeps the entry as a record.",
              ],
              [
                "Failed",
                "Reverse",
                "Some changes went through and some did not. Reverse undoes only the ones that did.",
              ],
              [
                "Reversed",
                "Delete (testing shortcut)",
                "Removes the old record.",
              ],
              [
                "Reverse failed",
                "Nothing",
                "The undo stopped partway. Open YNAB and check the categories shown in the entry.",
              ],
            ]}
          />
          <Tip>
            Reversing a paycheck split also puts the paycheck back on the list
            as waiting, so you can split it again properly.
          </Tip>
        </Feature>
      </TopicLayout>
    </GuideSection>
  );
}
