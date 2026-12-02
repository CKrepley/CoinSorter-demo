"use client";

/**
 * Drawn illustrations of CoinSorter's screens for the user-facing Guide tabs.
 * They use the app's own colour tokens so they follow light/dark mode, but
 * they are simplified drawings, not live screens.
 */

function Sw({ on }: { on: boolean }) {
  return (
    <span
      className={`relative inline-flex h-4 w-8 shrink-0 items-center rounded-full ${on ? "bg-primary" : "bg-muted-foreground/30"}`}
    >
      <span
        className={`inline-block size-3 rounded-full bg-white shadow transition-transform ${on ? "translate-x-4" : "translate-x-0.5"}`}
      />
    </span>
  );
}

function Btn({
  children,
  tone = "primary",
}: {
  children: React.ReactNode;
  tone?: "primary" | "outline" | "danger";
}) {
  const cls =
    tone === "primary"
      ? "bg-primary text-primary-foreground"
      : tone === "danger"
        ? "bg-destructive text-white"
        : "border bg-background";
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap ${cls}`}
    >
      {children}
    </span>
  );
}

function Field({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[11px] font-medium">{label}</span>
      <span className="bg-background rounded-md border px-2 py-1 text-xs">
        {value}
      </span>
      {hint && (
        <span className="text-muted-foreground text-[10px]">{hint}</span>
      )}
    </div>
  );
}

/** Numbered pin used to point at a part of a picture. */
function Pin({ n }: { n: number }) {
  return (
    <span className="bg-primary text-primary-foreground inline-flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold">
      {n}
    </span>
  );
}

const Section = ({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: React.ReactNode;
}) => (
  <div className="flex items-start gap-2 border-b px-3 py-2 last:border-0">
    <Pin n={n} />
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="text-muted-foreground text-[10px] font-semibold uppercase">
        {title}
      </span>
      {children}
    </div>
  </div>
);

const Stat = ({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: string;
}) => (
  <div className="flex flex-col">
    <span className="text-muted-foreground text-[10px] font-semibold uppercase">
      {label}
    </span>
    <span className={`text-sm font-semibold tabular-nums ${tone ?? ""}`}>
      {value}
    </span>
  </div>
);

const Cat = ({ name, v }: { name: string; v: string }) => (
  <div className="flex items-center justify-between gap-2 text-xs">
    <span>{name}</span>
    <span className="bg-background w-20 rounded border px-1.5 py-0.5 text-right tabular-nums">
      {v}
    </span>
  </div>
);

const Row = ({
  n,
  a,
  b,
  c,
}: {
  n: string;
  a: string;
  b: string;
  c: string;
}) => (
  <div className="grid grid-cols-[1fr_5rem_5rem_5rem] gap-2 text-xs tabular-nums">
    <span>{n}</span>
    <span className="text-muted-foreground text-right">{a}</span>
    <span className="text-primary text-right">{b}</span>
    <span className="text-right text-green-600">{c}</span>
  </div>
);

const Bar = ({ n, w, v }: { n: string; w: number; v: string }) => (
  <div className="grid grid-cols-[6rem_1fr_4rem] items-center gap-2 text-xs">
    <span>{n}</span>
    <span className="bg-muted h-3 overflow-hidden rounded">
      <span className="bg-primary block h-full" style={{ width: `${w}%` }} />
    </span>
    <span className="text-right tabular-nums">{v}</span>
  </div>
);

const Block = ({
  n,
  title,
  sub,
  right,
}: {
  n: number;
  title: string;
  sub: string;
  right?: React.ReactNode;
}) => (
  <div className="bg-background flex items-center gap-2 rounded-md border p-2">
    <Pin n={n} />
    <div className="min-w-0 flex-1">
      <div className="text-xs font-semibold">{title}</div>
      <div className="text-muted-foreground text-[11px]">{sub}</div>
    </div>
    {right}
  </div>
);

const R = (p: React.SVGProps<SVGRectElement>) => (
  <rect rx="3" fill="none" stroke="currentColor" strokeWidth="1.5" {...p} />
);

const F = (p: React.SVGProps<SVGRectElement>) => (
  <rect rx="3" fill="currentColor" opacity="0.25" {...p} />
);

export function MockFrame({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-background mx-auto w-full max-w-3xl overflow-hidden rounded-lg border shadow-sm">
      <div className="bg-muted flex items-center gap-1.5 border-b px-3 py-1.5">
        <span className="size-2 rounded-full bg-red-400" />
        <span className="size-2 rounded-full bg-amber-400" />
        <span className="size-2 rounded-full bg-green-400" />
        <span className="text-muted-foreground ml-2 text-[11px]">{title}</span>
      </div>
      <div className="p-3">{children}</div>
    </div>
  );
}

export function MockNav({
  active = "Distribution",
  badge = false,
}: {
  active?: string;
  badge?: boolean;
}) {
  const links = [
    "Transactions",
    "Distribution",
    "Schedule",
    "Reserves",
    "Budget",
    "Investments",
    "Mortgage",
    "Exchange",
  ];
  return (
    <MockFrame title="Top bar (every page)">
      <div className="flex items-center gap-3 overflow-x-auto text-xs whitespace-nowrap">
        <span className="shrink-0 text-sm font-bold">
          <span className="text-primary">Coin</span>Sorter
        </span>
        <div className="flex flex-1 items-center gap-3">
          {links.map((l) => (
            <span
              key={l}
              className={
                l === active
                  ? "border-primary border-b-2 pb-0.5 font-semibold"
                  : "text-muted-foreground"
              }
            >
              {l}
            </span>
          ))}
        </div>
        <span className="text-muted-foreground">Development ▾</span>
        {badge && (
          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-600">
            Local Testing
          </span>
        )}
        <span className="border-primary text-primary rounded-md border px-1.5 py-0.5">
          ⚙
        </span>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
        <span className="flex items-center gap-1">
          <Pin n={1} /> Logo = Home
        </span>
        <span className="flex items-center gap-1">
          <Pin n={2} /> Pages
        </span>
        <span className="flex items-center gap-1">
          <Pin n={3} /> Extra tools
        </span>
        {badge && (
          <span className="flex items-center gap-1">
            <Pin n={4} /> Safe mode is on
          </span>
        )}
        <span className="flex items-center gap-1">
          <Pin n={badge ? 5 : 4} /> Settings (gear)
        </span>
      </div>
    </MockFrame>
  );
}

export function MockGearMenu() {
  return (
    <div className="bg-background mx-auto w-full max-w-sm rounded-lg border shadow-md">
      <Section n={1} title="YNAB calls (this hour)">
        <span className="text-xs">
          <strong>37</strong> / 200
        </span>
      </Section>
      <Section n={2} title="Edit Mode">
        <span className="flex items-center gap-2 text-xs">
          <Sw on /> On
        </span>
      </Section>
      <Section n={3} title="Theme">
        <span className="flex items-center gap-2 text-xs">
          <Sw on={false} /> Light
        </span>
      </Section>
      <Section n={4} title="Local Testing (safe mode)">
        <span className="flex items-center gap-2 text-xs">
          <Sw on={false} /> Off
        </span>
      </Section>
      <Section n={5} title="YNAB">
        <span className="flex items-center gap-2">
          <Btn>Refresh</Btn>
          <span className="text-[11px]">☑ Auto-refresh hourly</span>
        </span>
        <span className="text-muted-foreground text-[10px]">
          Categories: updated today 9:14 AM
        </span>
      </Section>
      <Section n={6} title="Month History">
        <Btn>Refresh</Btn>
      </Section>
      <Section n={7} title="Paycheck Rules">
        <span className="flex items-center gap-2">
          <Btn>Check Rules</Btn>
          <span className="text-[11px]">☑ Automatic check</span>
        </span>
      </Section>
      <Section n={8} title="Schwab">
        <span className="flex items-center gap-2">
          <Btn>Refresh positions</Btn>
          <Btn tone="outline">Reconnect</Btn>
        </span>
      </Section>
    </div>
  );
}

export function MockSwitchPair() {
  return (
    <div className="mx-auto grid max-w-2xl grid-cols-1 gap-3 sm:grid-cols-2">
      {[false, true].map((on) => (
        <div key={String(on)} className="bg-background rounded-lg border p-3">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold">
            <Sw on={on} /> Edit Mode {on ? "ON" : "OFF"}
          </div>
          <div className="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-xs">
            <span>Groceries</span>
            {on ? (
              <span className="bg-background border-primary rounded border px-2 py-0.5">
                $ 650.00
              </span>
            ) : (
              <span>$650.00</span>
            )}
            <span className="text-muted-foreground">{on ? "👁̸  ⠿" : ""}</span>
          </div>
          <p className="text-muted-foreground mt-2 text-[11px]">
            {on
              ? "Targets can be typed, rows can be hidden, lists can be dragged."
              : "Clean, read-only view."}
          </p>
        </div>
      ))}
    </div>
  );
}

export function MockBadge() {
  return (
    <div className="mx-auto flex max-w-md flex-col gap-2">
      <div className="bg-background flex items-center justify-between rounded-lg border px-3 py-2 text-xs">
        <span className="font-semibold">
          <span className="text-primary">Coin</span>Sorter
        </span>
        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-600">
          Local Testing
        </span>
      </div>
      <p className="text-muted-foreground text-[11px]">
        Amber badge = safe mode. Nothing is sent to YNAB. No badge = real
        changes.
      </p>
    </div>
  );
}

export function MockRuleForm() {
  return (
    <MockFrame title="Add Rule">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Field label="Rule name" value="Main job" />
        <Field
          label="YNAB payee name"
          value="Acme Payroll*"
          hint="* matches any text"
        />
        <Field label="Memo" value="(blank)" hint="Blank = not annotated yet" />
        <Field label="Days of Month" value="1, 16" />
        <Field label="Tolerance (± days)" value="3" />
        <Field label="Look back" value="45 days" />
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Btn tone="outline">Cancel</Btn>
        <Btn>Save</Btn>
      </div>
    </MockFrame>
  );
}

export function MockSplitForm() {
  return (
    <MockFrame title="Distribute — Main job, Oct 16">
      <div className="bg-muted flex flex-col gap-2 rounded-md p-2">
        <div className="grid grid-cols-3 gap-2">
          <Stat label="Amount to distribute" value="$2,150.00" />
          <Stat label="Assigned" value="$2,000.00" />
          <Stat label="Still available" value="$150.00" />
        </div>
        <div className="flex flex-wrap items-center gap-1.5 border-t pt-2">
          <Btn tone="outline">Show All</Btn>
          <Btn tone="outline">Hide Unassigned</Btn>
          <Btn>Weekly Goals</Btn>
          <Btn>Monthly Goals</Btn>
          <Btn>Remaining Goal</Btn>
          <Btn>Quick</Btn>
          <span className="ml-auto flex gap-1.5">
            <Btn tone="outline">Reset</Btn>
            <Btn>Distribute</Btn>
          </span>
        </div>
      </div>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5 rounded-md border p-2">
          <span className="text-xs font-bold">Bills</span>
          <Cat name="Rent" v="750.00" />
          <Cat name="Electric" v="150.00" />
        </div>
        <div className="flex flex-col gap-1.5 rounded-md border p-2">
          <span className="text-xs font-bold">Funds</span>
          <Cat name="Food" v="600.00" />
          <Cat name="Fun" v="0.00" />
        </div>
      </div>
    </MockFrame>
  );
}

export function MockLogEntry() {
  return (
    <div className="bg-background mx-auto flex max-w-2xl flex-col gap-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold">Main job — $2,000.00</span>
        <span className="font-semibold text-green-600">Applied</span>
        <Btn tone="outline">Reverse</Btn>
      </div>
      <div className="text-muted-foreground grid grid-cols-[1fr_5rem_5rem_5rem] gap-2 border-b pb-1 text-[10px] uppercase">
        <span>Category</span>
        <span className="text-right">Before</span>
        <span className="text-right">Added</span>
        <span className="text-right">After</span>
      </div>
      <Row n="Rent" a="$0.00" b="+$750.00" c="$750.00" />
      <Row n="Electric" a="$20.00" b="+$150.00" c="$170.00" />
      <Row n="Food" a="$80.00" b="+$600.00" c="$680.00" />
    </div>
  );
}

export function MockWiring({
  left = ["Food", "Fun"],
  right = ["Groceries", "Restaurants", "Games"],
  links = [
    [0, 0],
    [0, 1],
    [1, 2],
  ],
  leftTitle = "Funds",
  rightTitle = "Spending",
}: {
  left?: string[];
  right?: string[];
  links?: [number, number][];
  leftTitle?: string;
  rightTitle?: string;
}) {
  const lh = 28;
  const h = Math.max(left.length, right.length) * lh + 8;
  const ly = (i: number) => 18 + i * lh;
  return (
    <div className="mx-auto max-w-xl">
      <div className="text-muted-foreground mb-1 flex justify-between text-[10px] font-semibold uppercase">
        <span>{leftTitle}</span>
        <span>{rightTitle}</span>
      </div>
      <div className="relative" style={{ height: h }}>
        <svg
          className="text-primary absolute inset-0 size-full"
          viewBox={`0 0 100 ${h}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {links.map(([a, b], i) => (
            <line
              key={i}
              x1="28"
              y1={ly(a)}
              x2="72"
              y2={ly(b)}
              stroke="currentColor"
              strokeWidth="1.2"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        <div className="absolute inset-y-0 left-0 flex w-[28%] flex-col gap-1">
          {left.map((n) => (
            <span
              key={n}
              className="border-primary bg-primary/10 rounded-md border px-2 text-xs leading-6 font-medium"
            >
              {n}
            </span>
          ))}
        </div>
        <div className="absolute inset-y-0 right-0 flex w-[28%] flex-col gap-1">
          {right.map((n) => (
            <span
              key={n}
              className="bg-background rounded-md border px-2 text-xs leading-6"
            >
              {n}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export function MockSweepSplit() {
  return (
    <div className="mx-auto flex max-w-md flex-col gap-2">
      <div className="bg-background rounded-md border p-2 text-xs">
        Groceries balance <strong>$182.00</strong> − goal{" "}
        <strong>$150.00</strong> = left over <strong>$32.00</strong>
      </div>
      <div className="flex h-7 overflow-hidden rounded-md text-[10px] font-semibold text-white">
        <div className="flex w-[80%] items-center justify-center bg-teal-600">
          Savings $25.60
        </div>
        <div className="flex w-[10%] items-center justify-center bg-amber-500" />
        <div className="flex w-[10%] items-center justify-center bg-amber-600" />
      </div>
      <div className="text-muted-foreground flex justify-between text-[11px]">
        <span>80% Savings</span>
        <span>10% Emergency $3.20</span>
        <span>10% Retirement $3.20</span>
      </div>
    </div>
  );
}

export function MockBudgetBars() {
  return (
    <MockFrame title="Budget — Spending Budget">
      <div className="flex flex-col gap-2">
        <Bar n="Groceries" w={80} v="$650" />
        <Bar n="Restaurants" w={40} v="$220" />
        <Bar n="Games" w={20} v="$100" />
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-xs">
          <span className="flex items-center gap-2">
            Overage multiplier{" "}
            <span className="bg-background rounded border px-2 py-0.5">
              1.15
            </span>
          </span>
          <span className="flex gap-2">
            <Btn tone="outline">Revert All</Btn>
            <Btn>Save</Btn>
          </span>
        </div>
      </div>
    </MockFrame>
  );
}

export function MockDistributionPage() {
  return (
    <MockFrame title="Distribution">
      <div className="flex flex-col gap-2">
        <Block
          n={1}
          title="Distribution Rules"
          sub="Your paycheck rules, with new paychecks listed under each"
          right={<Btn>Add Rule</Btn>}
        />
        <Block
          n={2}
          title="Distribution Log"
          sub="Every split you made, with Reverse"
        />
        <Block
          n={3}
          title="Funds Day Transfer"
          sub="Tops up spending categories on a schedule"
          right={
            <span className="flex items-center gap-1.5 text-[11px]">
              <Sw on /> Enabled <Btn>Manually Trigger</Btn>
            </span>
          }
        />
        <Block
          n={4}
          title="Sweep Budgets"
          sub="Moves leftovers to savings and reserves"
          right={
            <span className="flex items-center gap-1.5 text-[11px]">
              <Sw on /> Enabled <Btn>Manually Trigger</Btn>
            </span>
          }
        />
      </div>
    </MockFrame>
  );
}

export function MockMatch() {
  return (
    <div className="bg-background mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
      <div>
        <div className="text-sm font-semibold tabular-nums">$2,150.00</div>
        <div className="text-muted-foreground text-[11px]">
          Acme Payroll ref-8841 — 2026-10-16 — matched
        </div>
      </div>
      <span className="flex gap-2">
        <Btn>Distribute</Btn>
        <Btn tone="danger">Delete</Btn>
      </span>
    </div>
  );
}

/** Small wireframe tiles for the Overview's "where to start" cards. */
export function Thumb({
  kind,
}: {
  kind:
    "nav" | "gear" | "rule" | "split" | "undo" | "funds" | "sweep" | "budget";
}) {
  const common = {
    viewBox: "0 0 160 90",
    className: "text-primary h-24 w-full",
    "aria-hidden": true as const,
  };
  switch (kind) {
    case "nav":
      return (
        <svg {...common}>
          <R x="6" y="8" width="148" height="74" />
          <F x="6" y="8" width="148" height="14" />
          {[16, 40, 64, 88, 112].map((x) => (
            <F key={x} x={x} y="12" width="18" height="6" />
          ))}
          <R x="14" y="32" width="60" height="42" />
          <R x="82" y="32" width="64" height="18" />
          <R x="82" y="56" width="64" height="18" />
        </svg>
      );
    case "gear":
      return (
        <svg {...common}>
          <R x="40" y="6" width="80" height="78" />
          {[14, 28, 42, 56, 70].map((y) => (
            <g key={y}>
              <F x="48" y={y} width="40" height="6" />
              <R x="98" y={y - 1} width="14" height="8" />
            </g>
          ))}
        </svg>
      );
    case "rule":
      return (
        <svg {...common}>
          <R x="20" y="8" width="120" height="74" />
          {[18, 34, 50].map((y) => (
            <g key={y}>
              <F x="28" y={y} width="30" height="5" />
              <R x="62" y={y - 3} width="70" height="11" />
            </g>
          ))}
          <F x="96" y="66" width="36" height="10" />
        </svg>
      );
    case "split":
      return (
        <svg {...common}>
          <R x="8" y="8" width="144" height="18" />
          <F x="14" y="14" width="30" height="6" />
          <F x="62" y="14" width="30" height="6" />
          <F x="110" y="14" width="30" height="6" />
          <R x="8" y="34" width="68" height="48" />
          <R x="84" y="34" width="68" height="48" />
          {[44, 56, 68].map((y) => (
            <g key={y}>
              <F x="14" y={y} width="28" height="5" />
              <R x="48" y={y - 3} width="22" height="10" />
              <F x="90" y={y} width="28" height="5" />
              <R x="124" y={y - 3} width="22" height="10" />
            </g>
          ))}
        </svg>
      );
    case "undo":
      return (
        <svg {...common}>
          <R x="10" y="14" width="140" height="62" />
          <F x="18" y="22" width="60" height="6" />
          {[36, 48, 60].map((y) => (
            <F key={y} x="18" y={y} width="90" height="5" />
          ))}
          <R x="112" y="58" width="30" height="12" />
          <path
            d="M118 36 a8 8 0 1 1 2 10"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        </svg>
      );
    case "funds":
      return (
        <svg {...common}>
          {[16, 40, 64].map((y) => (
            <g key={y}>
              <R x="10" y={y} width="40" height="14" />
            </g>
          ))}
          {[10, 34, 58].map((y) => (
            <R key={y} x="110" y={y} width="40" height="14" />
          ))}
          <path
            d="M50 23 L110 17 M50 47 L110 41 M50 71 L110 65 M50 23 L110 41"
            stroke="currentColor"
            strokeWidth="1.5"
            fill="none"
          />
        </svg>
      );
    case "sweep":
      return (
        <svg {...common}>
          <R x="10" y="10" width="40" height="22" />
          <R x="10" y="52" width="40" height="22" />
          <path
            d="M50 21 L90 21 M50 63 L90 63 M90 21 L90 63"
            stroke="currentColor"
            strokeWidth="1.5"
            fill="none"
          />
          <F x="96" y="14" width="54" height="12" />
          <F x="96" y="34" width="26" height="12" />
          <F x="124" y="34" width="26" height="12" />
          <R x="96" y="58" width="54" height="16" />
        </svg>
      );
    case "budget":
      return (
        <svg {...common}>
          {[
            [14, 110],
            [30, 70],
            [46, 40],
          ].map(([y, w]) => (
            <g key={y}>
              <R x="10" y={y} width="140" height="10" />
              <F x="10" y={y} width={w} height="10" />
            </g>
          ))}
          <R x="10" y="66" width="30" height="14" />
          <F x="110" y="66" width="40" height="14" />
        </svg>
      );
  }
}
