/**
 * DEMO MODE ONLY — an in-process stand-in for api.ynab.com. `createYnabClient`
 * routes its `request()` here when DEMO_MODE=1, so every existing mapper/
 * caller runs unchanged against this wire-format (snake_case) data. Never
 * touches the network.
 *
 * State is module-level and per server instance: PATCHes (assign / goal
 * edits) persist for the life of the instance. The app's own "Local Testing"
 * layer (DB-backed) is what makes writes durable in the demo.
 */
import {
  DEMO_ACCOUNTS,
  DEMO_GROUPS,
  DEMO_PAYCHECK_MILLI,
  DEMO_PAYEE_NAME,
  DEMO_PLAN_ID,
  DEMO_PLAN_NAME,
  DEMO_SCHEDULED,
  DEMO_SPEND_PAYEES,
  demoId,
} from "./fixtures";
import type { DemoCategorySpec, DemoGoal } from "./fixtures";

const MONTHS_BACK = 12;

// ---------- date helpers (UTC, deterministic relative to "today") ----------
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (dt: Date) => `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
const monthStart = (y: number, m: number) => `${y}-${pad(m + 1)}-01`;
function today(): Date {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()));
}
function addMonths(first: string, delta: number): string {
  const [y, m] = first.split("-").map(Number) as [number, number];
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return monthStart(dt.getUTCFullYear(), dt.getUTCMonth());
}
const currentMonth = () => {
  const t = today();
  return monthStart(t.getUTCFullYear(), t.getUTCMonth());
};

// ---------- tiny seeded RNG ----------
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---------- state ----------
interface Cat {
  id: string;
  groupId: string;
  groupName: string;
  spec: DemoCategorySpec;
  goal: { type: DemoGoal["type"] | null; target: number | null; date: string | null; day: number | null; cadence: number | null; freq: number | null; whole: boolean | null };
  note: string | null;
}
interface Tx {
  id: string;
  date: string;
  amount: number;
  account: string;
  payee: string | null;
  category: string | null;
  memo: string | null;
}
interface State {
  stamp: string;
  cats: Cat[];
  txs: Tx[];
  /** month -> categoryId -> budgeted */
  budgeted: Map<string, Map<string, number>>;
  rta: number;
}
let state: State | null = null;

function build(): State {
  const t = today();
  const cur = currentMonth();
  const cats: Cat[] = [];
  for (const g of DEMO_GROUPS) {
    for (const spec of g.categories) {
      const goal = spec.goal;
      let date: string | null = null;
      if (goal?.type === "TBD") date = addMonths(cur, goal.monthsAhead);
      cats.push({
        id: demoId(`cat:${spec.name}`),
        groupId: demoId(`group:${g.name}`),
        groupName: g.name,
        spec,
        goal: goal
          ? {
              type: goal.type,
              target: goal.target,
              date,
              day: goal.type === "NEED" ? (goal.day ?? 1) : null,
              cadence: goal.type === "TBD" ? 0 : 1,
              freq: 1,
              whole: goal.type === "NEED" ? false : null,
            }
          : { type: null, target: null, date: null, day: null, cadence: null, freq: null, whole: null },
        note: null,
      });
    }
  }

  // Month budgets for history + current (current month starts with ~60% assigned).
  const budgeted = new Map<string, Map<string, number>>();
  for (let i = MONTHS_BACK; i >= 0; i--) {
    const m = addMonths(cur, -i);
    const r = rng(i * 7919 + 13);
    const row = new Map<string, number>();
    for (const c of cats) {
      if (c.spec.monthlyBudget === 0) continue;
      const jitter = i === 0 ? 0.6 : 0.95 + r() * 0.1;
      row.set(c.id, Math.round((c.spec.monthlyBudget * jitter) / 1000) * 1000);
    }
    budgeted.set(m, row);
  }

  // Transactions: biweekly paycheck + spending across the history window.
  const txs: Tx[] = [];
  const r = rng(424242);
  const startDate = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - MONTHS_BACK, 1));
  // Most recent Friday on/before today, then step back 14 days.
  const lastFri = new Date(t);
  lastFri.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 2) % 7));
  for (let p = new Date(lastFri); p >= startDate; p.setUTCDate(p.getUTCDate() - 14)) {
    txs.push({
      id: demoId(`tx:pay:${iso(p)}`),
      date: iso(p),
      amount: DEMO_PAYCHECK_MILLI,
      account: "Everyday Checking",
      payee: DEMO_PAYEE_NAME,
      category: "Inflow: Ready to Assign",
      memo: null,
    });
  }
  for (const c of cats) {
    const payees = DEMO_SPEND_PAYEES[c.spec.name];
    if (!payees || c.spec.monthlySpend === 0) continue;
    for (let i = MONTHS_BACK; i >= 0; i--) {
      const m = addMonths(cur, -i);
      const [y, mo] = m.split("-").map(Number) as [number, number];
      const n = 2 + Math.floor(r() * 3);
      const total = c.spec.monthlySpend * (0.8 + r() * 0.35);
      for (let k = 0; k < n; k++) {
        const day = 1 + Math.floor(r() * 27);
        const dt = new Date(Date.UTC(y, mo - 1, day));
        if (dt > t) continue;
        txs.push({
          id: demoId(`tx:${c.spec.name}:${m}:${k}`),
          date: iso(dt),
          amount: -Math.round(total / n / 10) * 10,
          account: "Everyday Visa",
          payee: payees[Math.floor(r() * payees.length)] ?? payees[0] ?? null,
          category: c.spec.name,
          memo: null,
        });
      }
    }
  }
  for (const s of DEMO_SCHEDULED) {
    for (let i = MONTHS_BACK; i >= 0; i--) {
      const m = addMonths(cur, -i);
      const [y, mo] = m.split("-").map(Number) as [number, number];
      const dt = new Date(Date.UTC(y, mo - 1, s.day));
      if (dt > t) continue;
      txs.push({
        id: demoId(`tx:sched:${s.name}:${m}`),
        date: iso(dt),
        amount: s.amount,
        account: s.account,
        payee: s.payee,
        category: s.category,
        memo: null,
      });
    }
  }
  txs.sort((a, b) => (a.date < b.date ? 1 : -1));

  return { stamp: iso(t), cats, txs, budgeted, rta: DEMO_PAYCHECK_MILLI };
}

/** Drops the fake YNAB's in-memory state; the next request rebuilds it pristine. */
export function resetDemoYnabState(): void {
  state = null;
}

function getState(): State {
  // Rebuild when the UTC day rolls so relative dates stay fresh.
  if (!state || state.stamp !== iso(today())) state = build();
  return state;
}

// ---------- computations ----------
const catById = (s: State, id: string) => s.cats.find((c) => c.id === id);
const txInMonth = (s: State, month: string) => s.txs.filter((t) => t.date.startsWith(month.slice(0, 7)));

function categoryWire(s: State, c: Cat, month: string) {
  const cur = currentMonth();
  const budgeted = s.budgeted.get(month)?.get(c.id) ?? 0;
  const activity = txInMonth(s, month)
    .filter((t) => t.category === c.spec.name)
    .reduce((sum, t) => sum + t.amount, 0);
  // Carry-in shrinks going back in time just enough to look plausible.
  const monthsFromCur = monthDiff(cur, month);
  const carry = Math.max(0, c.spec.carryIn + monthsFromCur * Math.round(c.spec.monthlyBudget * 0.3));
  const balance = carry + budgeted + activity;
  const g = c.goal;
  const hasGoal = g.type != null && g.target != null;
  const overallFunded = hasGoal ? Math.min(Math.max(balance, 0) + Math.abs(activity), g.target ?? 0) : null;
  const underFunded = hasGoal && g.type === "NEED" ? Math.max(0, (g.target ?? 0) - budgeted) : hasGoal ? Math.max(0, (g.target ?? 0) - balance) : null;
  return {
    id: c.id,
    category_group_id: c.groupId,
    category_group_name: c.groupName,
    name: c.spec.name,
    hidden: !!c.spec.hidden,
    deleted: false,
    original_category_group_id: null,
    note: c.note,
    budgeted,
    activity,
    balance,
    goal_type: g.type,
    goal_needs_whole_amount: g.whole,
    goal_day: g.day,
    goal_cadence: g.cadence,
    goal_cadence_frequency: g.freq,
    goal_creation_month: hasGoal ? addMonths(cur, -12) : null,
    goal_target: g.target,
    goal_target_month: g.date,
    goal_target_date: g.date,
    goal_percentage_complete: hasGoal && g.target ? Math.min(100, Math.round(((overallFunded ?? 0) / g.target) * 100)) : null,
    goal_months_to_budget: hasGoal ? 1 : null,
    goal_under_funded: underFunded,
    goal_overall_funded: overallFunded,
    goal_overall_left: hasGoal && g.target ? Math.max(0, g.target - (overallFunded ?? 0)) : null,
  };
}

function monthDiff(from: string, to: string): number {
  const [fy, fm] = from.split("-").map(Number) as [number, number];
  const [ty, tm] = to.split("-").map(Number) as [number, number];
  return (fy - ty) * 12 + (fm - tm);
}

function monthWire(s: State, month: string, withCategories: boolean) {
  const cats = s.cats.map((c) => categoryWire(s, c, month));
  const budgeted = cats.reduce((a, c) => a + c.budgeted, 0);
  const txs = txInMonth(s, month);
  const income = txs.filter((t) => t.amount > 0).reduce((a, t) => a + t.amount, 0);
  const activity = txs.reduce((a, t) => a + t.amount, 0);
  return {
    month,
    to_be_budgeted: month === currentMonth() ? s.rta : 0,
    budgeted,
    activity,
    income,
    deleted: false,
    ...(withCategories ? { categories: cats } : {}),
  };
}

function txWire(s: State, t: Tx) {
  return {
    id: t.id,
    date: t.date,
    amount: t.amount,
    account_id: demoId(`acct:${t.account}`),
    account_name: t.account,
    payee_id: t.payee ? demoId(`payee:${t.payee}`) : null,
    payee_name: t.payee,
    category_id: t.category ? (s.cats.find((c) => c.spec.name === t.category)?.id ?? null) : null,
    category_name: t.category,
    memo: t.memo,
    cleared: "cleared" as const,
    deleted: false,
    subtransactions: [],
  };
}

function allPayees(s: State) {
  const names = new Set<string>([DEMO_PAYEE_NAME]);
  for (const t of s.txs) if (t.payee) names.add(t.payee);
  return [...names].map((name) => ({ id: demoId(`payee:${name}`), name, deleted: false }));
}

// ---------- request router ----------
export class DemoNotFoundError extends Error {}

export async function handleDemoRequest(endpoint: string, init?: RequestInit): Promise<unknown> {
  const s = getState();
  const method = (init?.method ?? "GET").toUpperCase();
  const [path = "", query = ""] = endpoint.split("?");
  const qp = new URLSearchParams(query);
  const ok = (data: unknown) => ({ data });

  if (path === "/plans") return ok({ plans: [{ id: DEMO_PLAN_ID, name: DEMO_PLAN_NAME }] });

  const m = path.match(/^\/plans\/[^/]+(\/.*)?$/);
  const sub = m?.[1] ?? "";

  if (sub === "/payees") return ok({ payees: allPayees(s) });

  let mm = sub.match(/^\/payees\/([^/]+)\/transactions$/);
  if (mm) {
    const since = qp.get("since_date") ?? "0000-01-01";
    const until = qp.get("until_date") ?? "9999-12-31";
    const name = allPayees(s).find((p) => p.id === mm?.[1])?.name;
    return ok({
      transactions: s.txs.filter((t) => t.payee === name && t.date >= since && t.date <= until).map((t) => txWire(s, t)),
    });
  }

  if (sub === "/transactions") {
    const since = qp.get("since_date") ?? "0000-01-01";
    return ok({ transactions: s.txs.filter((t) => t.date >= since).map((t) => txWire(s, t)) });
  }

  if (sub === "/scheduled_transactions") {
    const t = today();
    return ok({
      scheduled_transactions: DEMO_SCHEDULED.map((x) => {
        let next = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), x.day));
        if (next <= t) next = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, x.day));
        return {
          id: demoId(`sched:${x.name}`),
          date_next: iso(next),
          amount: x.amount,
          account_id: demoId(`acct:${x.account}`),
          account_name: x.account,
          payee_id: demoId(`payee:${x.payee}`),
          payee_name: x.payee,
          category_id: s.cats.find((c) => c.spec.name === x.category)?.id ?? null,
          category_name: x.category,
          memo: null,
          deleted: false,
        };
      }),
    });
  }

  if (sub === "/accounts") {
    return ok({
      accounts: DEMO_ACCOUNTS.map((a) => ({
        id: demoId(`acct:${a.name}`),
        name: a.name,
        type: a.type,
        closed: false,
        balance: a.balance,
        deleted: false,
      })),
    });
  }

  if (sub === "/categories" && method === "GET") {
    const cur = currentMonth();
    return ok({
      category_groups: DEMO_GROUPS.map((g) => ({
        id: demoId(`group:${g.name}`),
        name: g.name,
        hidden: !!g.hidden,
        internal: !!g.internal,
        deleted: false,
        categories: s.cats.filter((c) => c.groupName === g.name).map((c) => categoryWire(s, c, cur)),
      })),
    });
  }

  if (sub === "/months") {
    const cur = currentMonth();
    const out: { month: string; deleted: boolean }[] = [{ month: addMonths(cur, 1), deleted: false }];
    for (let i = 0; i <= MONTHS_BACK; i++) out.push({ month: addMonths(cur, -i), deleted: false });
    return ok({ months: out });
  }

  mm = sub.match(/^\/months\/([^/]+)$/);
  if (mm) {
    const month = mm[1] === "current" ? currentMonth() : (mm[1] as string);
    return ok({ month: monthWire(s, month, true) });
  }

  mm = sub.match(/^\/months\/([^/]+)\/categories\/([^/]+)$/);
  if (mm) {
    const month = mm[1] === "current" ? currentMonth() : (mm[1] as string);
    const cat = catById(s, mm[2] as string);
    if (!cat) throw new DemoNotFoundError(`demo: unknown category ${mm[2]}`);
    if (method === "PATCH") {
      const body = JSON.parse(String(init?.body ?? "{}")) as { category?: { budgeted?: number } };
      const next = body.category?.budgeted;
      if (typeof next === "number") {
        const row = s.budgeted.get(month) ?? new Map<string, number>();
        const prev = row.get(cat.id) ?? 0;
        if (month === currentMonth()) s.rta -= next - prev;
        row.set(cat.id, next);
        s.budgeted.set(month, row);
      }
    }
    return ok({ category: categoryWire(s, cat, month) });
  }

  mm = sub.match(/^\/categories\/([^/]+)$/);
  if (mm && method === "PATCH") {
    const cat = catById(s, mm[1] as string);
    if (!cat) throw new DemoNotFoundError(`demo: unknown category ${mm[1]}`);
    const body = (JSON.parse(String(init?.body ?? "{}")) as { category?: Record<string, unknown> }).category ?? {};
    if ("goal_target" in body) cat.goal.target = (body.goal_target as number | null) ?? null;
    if ("goal_target_date" in body) cat.goal.date = (body.goal_target_date as string | null) ?? null;
    if (body.goal_type === null) cat.goal = { type: null, target: null, date: null, day: null, cadence: null, freq: null, whole: null };
    return ok({ category: categoryWire(s, cat, currentMonth()) });
  }

  throw new DemoNotFoundError(`demo: unhandled YNAB endpoint ${method} ${endpoint}`);
}
