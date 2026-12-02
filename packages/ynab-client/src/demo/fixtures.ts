/**
 * DEMO MODE ONLY — an entirely invented household. Nothing here is derived
 * from real YNAB data. All IDs are deterministic RFC-4122-shaped UUIDs (the
 * app validates some of them with `z.uuid()`), so the seed script can
 * reference them by `demoId("cat:Groceries")`.
 *
 * Amounts are milliunits (1000 = $1.00).
 */

/** Deterministic UUID (v4-shaped) from a seed string. */
export function demoId(seed: string): string {
  const h = [0x811c9dc5, 0x01000193, 0xdeadbeef, 0xcafebabe];
  for (let i = 0; i < seed.length; i++) {
    const c = seed.charCodeAt(i);
    for (let k = 0; k < 4; k++) {
      h[k] = Math.imul((h[k] ?? 0) ^ (c + k * 31), 0x01000193) >>> 0;
      h[k] = ((h[k] ?? 0) ^ ((h[(k + 1) % 4] ?? 0) >>> 13)) >>> 0;
    }
  }
  const hex = h.map((n) => n.toString(16).padStart(8, "0")).join("");
  const variant = "89ab"[parseInt(hex[16] ?? "0", 16) % 4];
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export const DEMO_PLAN_ID = demoId("plan:demo");
export const DEMO_PLAN_NAME = "Demo Household";
export const DEMO_PAYEE_NAME = "Acme Corp Payroll";
export const DEMO_PAYCHECK_MILLI = 3_150_000;

export type DemoGoal =
  | { type: "NEED"; target: number; day?: number }
  | { type: "TB"; target: number }
  | { type: "TBD"; target: number; monthsAhead: number }
  | { type: "MF"; target: number }
  | { type: "DEBT"; target: number };

export interface DemoCategorySpec {
  name: string;
  /** Typical monthly spend (positive, milliunits). */
  monthlySpend: number;
  /** Typical monthly assignment (positive, milliunits). */
  monthlyBudget: number;
  /** Carry-in balance at the start of the current month. */
  carryIn: number;
  goal?: DemoGoal;
  hidden?: boolean;
}

export interface DemoGroupSpec {
  name: string;
  internal?: boolean;
  hidden?: boolean;
  categories: DemoCategorySpec[];
}

const d = (n: number) => Math.round(n * 1000);

export const DEMO_GROUPS: DemoGroupSpec[] = [
  {
    name: "Internal Master Category",
    hidden: true,
    categories: [
      { name: "Inflow: Ready to Assign", monthlySpend: 0, monthlyBudget: 0, carryIn: 0, hidden: true },
    ],
  },
  {
    name: "Bills",
    internal: true,
    categories: [
      { name: "Mortgage", monthlySpend: d(1850), monthlyBudget: d(1850), carryIn: 0, goal: { type: "NEED", target: d(1850), day: 1 } },
      { name: "Electric", monthlySpend: d(118), monthlyBudget: d(120), carryIn: d(12), goal: { type: "NEED", target: d(120), day: 18 } },
      { name: "Water & Sewer", monthlySpend: d(62), monthlyBudget: d(65), carryIn: d(4), goal: { type: "NEED", target: d(65), day: 22 } },
      { name: "Internet", monthlySpend: d(70), monthlyBudget: d(70), carryIn: 0, goal: { type: "NEED", target: d(70), day: 9 } },
      { name: "Phone", monthlySpend: d(95), monthlyBudget: d(95), carryIn: 0, goal: { type: "NEED", target: d(95), day: 14 } },
      { name: "Auto Insurance", monthlySpend: d(140), monthlyBudget: d(140), carryIn: 0, goal: { type: "NEED", target: d(140), day: 5 } },
    ],
  },
  {
    name: "Subscriptions",
    internal: true,
    categories: [
      { name: "Streaming", monthlySpend: d(32), monthlyBudget: d(32), carryIn: 0, goal: { type: "NEED", target: d(32), day: 11 } },
      { name: "Music", monthlySpend: d(11), monthlyBudget: d(11), carryIn: 0, goal: { type: "NEED", target: d(11), day: 3 } },
      { name: "Cloud Storage", monthlySpend: d(10), monthlyBudget: d(10), carryIn: 0, goal: { type: "NEED", target: d(10), day: 20 } },
    ],
  },
  {
    name: "Credit Card Payments",
    internal: true,
    categories: [
      { name: "Everyday Visa", monthlySpend: 0, monthlyBudget: d(1100), carryIn: d(240) },
      { name: "Store Card", monthlySpend: 0, monthlyBudget: d(150), carryIn: d(30) },
    ],
  },
  {
    name: "Spending",
    internal: true,
    categories: [
      { name: "Groceries", monthlySpend: d(640), monthlyBudget: d(650), carryIn: d(38), goal: { type: "TB", target: d(650) } },
      { name: "Dining Out", monthlySpend: d(210), monthlyBudget: d(220), carryIn: d(25), goal: { type: "TB", target: d(220) } },
      { name: "Gas & Fuel", monthlySpend: d(165), monthlyBudget: d(170), carryIn: d(18), goal: { type: "TB", target: d(170) } },
      { name: "Household Supplies", monthlySpend: d(85), monthlyBudget: d(90), carryIn: d(10), goal: { type: "TB", target: d(90) } },
      { name: "Clothing", monthlySpend: d(70), monthlyBudget: d(75), carryIn: d(22), goal: { type: "TB", target: d(75) } },
      { name: "Miscellaneous", monthlySpend: d(95), monthlyBudget: d(100), carryIn: d(15), goal: { type: "TB", target: d(100) } },
    ],
  },
  {
    name: "Funds",
    internal: true,
    categories: [
      { name: "Personal", monthlySpend: d(90), monthlyBudget: d(120), carryIn: d(210), goal: { type: "NEED", target: d(120) } },
      { name: "Home Repairs", monthlySpend: d(40), monthlyBudget: d(200), carryIn: d(1320), goal: { type: "NEED", target: d(200) } },
      { name: "Car Maintenance", monthlySpend: d(55), monthlyBudget: d(130), carryIn: d(640), goal: { type: "NEED", target: d(130) } },
      { name: "Gifts", monthlySpend: d(60), monthlyBudget: d(80), carryIn: d(175), goal: { type: "NEED", target: d(80) } },
      { name: "Medical", monthlySpend: d(45), monthlyBudget: d(100), carryIn: d(420), goal: { type: "NEED", target: d(100) } },
    ],
  },
  {
    name: "Savings",
    internal: true,
    categories: [
      { name: "Vacation", monthlySpend: 0, monthlyBudget: d(250), carryIn: d(1500), goal: { type: "TBD", target: d(4000), monthsAhead: 8 } },
      { name: "New Appliances", monthlySpend: 0, monthlyBudget: d(150), carryIn: d(900), goal: { type: "TBD", target: d(2500), monthsAhead: 11 } },
      { name: "Car Replacement", monthlySpend: 0, monthlyBudget: d(300), carryIn: d(4200), goal: { type: "TBD", target: d(12000), monthsAhead: 24 } },
    ],
  },
  {
    name: "Reserves",
    internal: true,
    categories: [
      { name: "Emergency", monthlySpend: 0, monthlyBudget: d(400), carryIn: d(9800), goal: { type: "TB", target: d(400) } },
      { name: "Retirement", monthlySpend: 0, monthlyBudget: d(500), carryIn: d(15200), goal: { type: "MF", target: d(500) } },
    ],
  },
];

export interface DemoAccountSpec {
  name: string;
  type: string;
  balance: number;
}

export const DEMO_ACCOUNTS: DemoAccountSpec[] = [
  { name: "Everyday Checking", type: "checking", balance: d(6840) },
  { name: "High-Yield Savings", type: "savings", balance: d(31200) },
  { name: "Everyday Visa", type: "creditCard", balance: -d(1384) },
  { name: "Store Card", type: "creditCard", balance: -d(212) },
  { name: "Mortgage", type: "mortgage", balance: -d(248000) },
];

export const DEMO_SCHEDULED: {
  name: string;
  payee: string;
  amount: number;
  day: number;
  category: string;
  account: string;
}[] = [
  { name: "Mortgage", payee: "First Federal Mortgage", amount: -d(1850), day: 1, category: "Mortgage", account: "Everyday Checking" },
  { name: "Electric", payee: "City Power & Light", amount: -d(118), day: 18, category: "Electric", account: "Everyday Visa" },
  { name: "Water", payee: "Municipal Water", amount: -d(62), day: 22, category: "Water & Sewer", account: "Everyday Checking" },
  { name: "Internet", payee: "FiberNet", amount: -d(70), day: 9, category: "Internet", account: "Everyday Visa" },
  { name: "Phone", payee: "Cellular One", amount: -d(95), day: 14, category: "Phone", account: "Everyday Visa" },
  { name: "Auto Insurance", payee: "Safe Harbor Insurance", amount: -d(140), day: 5, category: "Auto Insurance", account: "Everyday Checking" },
  { name: "Streaming", payee: "StreamBox", amount: -d(32), day: 11, category: "Streaming", account: "Everyday Visa" },
  { name: "Music", payee: "TuneLoop", amount: -d(11), day: 3, category: "Music", account: "Everyday Visa" },
  { name: "Cloud Storage", payee: "CloudLocker", amount: -d(10), day: 20, category: "Cloud Storage", account: "Everyday Visa" },
];

/** Payees used for generated everyday spending, keyed by category name. */
export const DEMO_SPEND_PAYEES: Record<string, string[]> = {
  Groceries: ["Greenfield Market", "Corner Grocer", "Bulk Barn Foods"],
  "Dining Out": ["Luigi's Trattoria", "Taco Corner", "Maple Diner"],
  "Gas & Fuel": ["Fuel Stop", "QuickFill"],
  "Household Supplies": ["HomeGoods Depot", "Dollar Central"],
  Clothing: ["Threadbare Apparel"],
  Miscellaneous: ["Amazon-ish Marketplace", "Corner Pharmacy"],
  Personal: ["Hobby Hut", "Bookshelf Café"],
  "Home Repairs": ["Hardware Hank"],
  "Car Maintenance": ["Quick Lube Express"],
  Gifts: ["Giftables"],
  Medical: ["Downtown Clinic", "Corner Pharmacy"],
};
