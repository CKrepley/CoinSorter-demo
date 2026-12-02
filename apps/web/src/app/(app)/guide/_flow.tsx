"use client";

type Tone = "sky" | "emerald" | "violet" | "amber" | "teal";

const TONES: Record<Tone, { border: string; chip: string; num: string }> = {
  sky: {
    border: "border-sky-500/50 bg-sky-500/5",
    chip: "bg-sky-500/15 text-sky-600",
    num: "bg-sky-500",
  },
  emerald: {
    border: "border-emerald-500/50 bg-emerald-500/5",
    chip: "bg-emerald-500/15 text-emerald-600",
    num: "bg-emerald-500",
  },
  violet: {
    border: "border-violet-500/50 bg-violet-500/5",
    chip: "bg-violet-500/15 text-violet-600",
    num: "bg-violet-500",
  },
  amber: {
    border: "border-amber-500/50 bg-amber-500/5",
    chip: "bg-amber-500/15 text-amber-600",
    num: "bg-amber-500",
  },
  teal: {
    border: "border-teal-500/50 bg-teal-500/5",
    chip: "bg-teal-500/15 text-teal-600",
    num: "bg-teal-500",
  },
};

function FlowNode({
  n,
  tone,
  title,
  detail,
  tags,
  href,
  grow = 1,
  children,
}: {
  n: number;
  tone: Tone;
  title: string;
  detail: React.ReactNode;
  tags?: string[];
  href?: string;
  grow?: number;
  children?: React.ReactNode;
}) {
  const t = TONES[tone];
  return (
    <div
      style={{ flexGrow: grow }}
      className={`min-w-0 basis-0 rounded-xl border-2 p-3 max-lg:basis-auto ${t.border}`}
    >
      <div className="flex items-center gap-2">
        <span
          className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${t.num}`}
        >
          {n}
        </span>
        <h4 className="min-w-0 text-sm leading-tight font-bold">{title}</h4>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {tags?.map((tag) => (
          <span
            key={tag}
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${t.chip}`}
          >
            {tag}
          </span>
        ))}
        {href && (
          <a
            href={href}
            className="text-muted-foreground ml-auto text-[11px] underline"
          >
            details
          </a>
        )}
      </div>
      <p className="text-muted-foreground mt-1.5 text-xs">{detail}</p>
      {children && <div className="mt-2">{children}</div>}
    </div>
  );
}

/** A short connector between two stages: a lettered badge on an arrow. The
 * full wording for each letter is listed under the chart. Points right on
 * wide screens, down on narrow ones. */
function FlowArrow({ k }: { k: string }) {
  return (
    <div className="flex shrink-0 flex-col items-center justify-center gap-0.5 max-lg:py-1 lg:w-9">
      <span className="bg-primary text-primary-foreground flex size-5 items-center justify-center rounded-full text-[11px] font-bold">
        {k}
      </span>
      <svg
        width="28"
        height="14"
        viewBox="0 0 28 14"
        aria-hidden="true"
        className="text-muted-foreground max-lg:rotate-90"
      >
        <line
          x1="0"
          y1="7"
          x2="18"
          y2="7"
          stroke="currentColor"
          strokeWidth="2"
        />
        <polygon points="16,1 27,7 16,13" fill="currentColor" />
      </svg>
    </div>
  );
}

function Pill({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`rounded-md border px-2 py-1 text-xs font-medium ${className}`}
    >
      {children}
    </span>
  );
}

/** The whole money flow as a left-to-right flowchart (stacks top-to-bottom on
 * narrow screens, never scrolls sideways). Each lettered arrow is a real YNAB
 * budgeted-amount change, or a local preview if Local Testing is on. */
export function MoneyFlow() {
  const arrows: [string, React.ReactNode][] = [
    [
      "A",
      <>
        CoinSorter saves a note that a paycheck arrived. Nothing changes in YNAB
        yet. (It looks on its own only if you turn on the automatic check.)
      </>,
    ],
    [
      "B",
      <>
        In YNAB, each category you chose gets the amount you typed, taken out of
        Ready to Assign.
      </>,
    ],
    [
      "C",
      <>
        Funds Day: money moves out of each Funds category into the Spending
        categories linked to it, based on each Spending category&rsquo;s goal.
      </>,
    ],
    [
      "D",
      <>
        Sweep: whatever a Spending category holds above its goal is taken out
        and split as shown in stage 5.
      </>,
    ],
    [
      "E",
      <>
        Your Savings balances show up in Exchange (after a refresh). Exchange
        only displays them.
      </>,
    ],
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground font-semibold uppercase">
          Legend
        </span>
        <Pill className="border-sky-500/50 text-sky-600">
          Detect (read-only)
        </Pill>
        <Pill className="border-emerald-500/50 text-emerald-600">
          Manual click
        </Pill>
        <Pill className="border-violet-500/50 text-violet-600">
          Daily cron or manual
        </Pill>
        <Pill className="border-teal-500/50 text-teal-600">Display only</Pill>
      </div>

      <div className="bg-background/50 flex flex-col items-stretch rounded-xl border p-3 lg:flex-row">
        <FlowNode
          n={1}
          tone="sky"
          title="Income arrives"
          tags={["Detect"]}
          href="#f2"
          detail="A Paycheck Rule matches payee, day and memo, or a Ready to Assign inflow is spotted."
        />
        <FlowArrow k="A" />
        <FlowNode
          n={2}
          tone="emerald"
          title="Distribution"
          tags={["Manual click"]}
          href="#f3"
          detail="You split the amount across categories; the rule's template pre-fills it."
        />
        <FlowArrow k="B" />
        <FlowNode
          n={3}
          tone="emerald"
          title="Funded categories"
          href="#f4"
          detail="Each category's YNAB goal sets what it needs."
        >
          <div className="flex flex-wrap gap-1">
            {[
              "Credit Cards",
              "Bills",
              "Subscriptions",
              "Provisions",
              "Reserves",
            ].map((c) => (
              <Pill key={c} className="bg-background text-[10px]">
                {c}
              </Pill>
            ))}
            <Pill className="border-violet-500/60 bg-violet-500/10 text-[10px] text-violet-600">
              Funds
            </Pill>
          </div>
        </FlowNode>
        <FlowArrow k="C" />
        <FlowNode
          n={4}
          tone="violet"
          title="Spending"
          tags={["Cron or manual"]}
          href="#f6"
          detail="Groceries, restaurants and so on. What stays above the goal target is the excess."
        />
        <FlowArrow k="D" />
        <FlowNode
          n={5}
          tone="violet"
          title="Sweep split"
          tags={["Cron or manual"]}
          href="#f7"
          grow={1.15}
          detail="Computed on the server for each excess."
        >
          <div
            className="flex h-7 w-full overflow-hidden rounded-md text-[10px] font-semibold text-white"
            role="img"
            aria-label="80 percent to Savings, 10 percent to Emergency, 10 percent to Retirement"
          >
            <div className="flex w-[80%] items-center justify-center bg-teal-600">
              80%
            </div>
            <div className="flex w-[10%] items-center justify-center bg-amber-500" />
            <div className="flex w-[10%] items-center justify-center bg-amber-600" />
          </div>
          <ul className="mt-1.5 space-y-0.5 text-[11px]">
            <li>
              <span className="mr-1 inline-block size-2 rounded-sm bg-teal-600" />
              <strong>80%</strong> to the wired Savings
            </li>
            <li>
              <span className="mr-1 inline-block size-2 rounded-sm bg-amber-500" />
              <strong>10%</strong> to Emergency
            </li>
            <li>
              <span className="mr-1 inline-block size-2 rounded-sm bg-amber-600" />
              <strong>10%</strong> to Retirement
            </li>
          </ul>
        </FlowNode>
        <FlowArrow k="E" />
        <FlowNode
          n={6}
          tone="teal"
          title="Exchange"
          tags={["Display only"]}
          href="#f15"
          detail="Purchasing power for the wishlist. Never writes to YNAB."
        />
      </div>

      <ol className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-sm md:grid-cols-2">
        {arrows.map(([k, text]) => (
          <li key={k} className="flex gap-2">
            <span className="bg-primary text-primary-foreground flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold">
              {k}
            </span>
            <span className="text-muted-foreground">{text}</span>
          </li>
        ))}
      </ol>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-xl border-2 border-dashed border-red-500/50 bg-red-500/5 p-3 text-sm">
          <strong>Local Testing gate (Settings menu)</strong>
          <p className="text-muted-foreground mt-1">
            Wraps the three write arrows (B, C, D) and goal edits.{" "}
            <strong>On:</strong> each is only logged as &ldquo;previewed&rdquo;.{" "}
            <strong>Off (default):</strong> the writes are real, and Reverse
            issues the opposite writes.
          </p>
        </div>
        <div className="rounded-xl border-2 border-dashed p-3 text-sm">
          <strong>Where the audit log fits</strong>
          <p className="text-muted-foreground mt-1">
            Each of those three moves records balance before, change and balance
            after, and can be reversed from the Distribution page.
          </p>
        </div>
      </div>
    </div>
  );
}
