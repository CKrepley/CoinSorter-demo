/**
 * DEMO MODE ONLY — seeds the app's OWN tables with invented data that lines up
 * with the in-process fake YNAB (packages/ynab-client/src/demo). Run via
 * `pnpm -F @coinsorter/db seed:demo` against a throwaway demo database ONLY.
 *
 * Safety gates (all required):
 *   - DEMO_MODE=1
 *   - DATABASE_URL set
 *   - DEMO_DATABASE_CONFIRM === hostname of DATABASE_URL
 *   - if any seeded table already has rows, the app_settings singleton must
 *     exist with localTestingEnabled=true (i.e. it looks like a demo DB, not
 *     real data) — otherwise abort before deleting anything.
 *
 * Idempotent: deletes everything it seeds (children first), then re-inserts.
 * Schwab tables are untouched. YNAB cache tables are emptied (not seeded) —
 * the app refreshes them from the fake YNAB on load.
 */
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";

import {
  DEMO_GROUPS,
  DEMO_PAYCHECK_MILLI,
  DEMO_PAYEE_NAME,
  DEMO_PLAN_ID,
  demoId,
} from "@coinsorter/ynab-client";
import * as schema from "./schema";

const {
  AppSettings,
  CheckSettings,
  Debt,
  DirectDistribution,
  DirectDistributionSplit,
  DistributionHistory,
  DistributionRuleConfig,
  DistributionSplit,
  FundCategory,
  FundGroup,
  FundItem,
  LocalTestingCategoryGoalOverride,
  MortgageSettings,
  RetirementSettings,
  PaycheckRule,
  PaycheckRuleMatch,
  ReserveCategoryConfig,
  ReserveGroupWeight,
  ReservoirCheckSettings,
  ReservoirRule,
  SavingsSweepRule,
  ScheduleHiddenCategory,
  SharedFund,
  SweepHistory,
  SweepSettings,
  TransferHistory,
  TransferRule,
  YnabApiCallLog,
  YnabCategoryCache,
  YnabCategoryMonthHistoryCache,
  YnabTransactionCache,
} = schema;

// ---------------------------------------------------------------- safety ---

type DemoDb = NeonHttpDatabase<typeof schema>;

/** Set by `seedDemo()` for the duration of a run (one run at a time). */
let db!: DemoDb;

function fail(msg: string): never {
  throw new Error(`seed:demo ABORTED — ${msg}`);
}

const SEEDED_TABLES = [
  AppSettings,
  LocalTestingCategoryGoalOverride,
  CheckSettings,
  YnabApiCallLog,
  Debt,
  DistributionHistory,
  DistributionSplit,
  DistributionRuleConfig,
  DirectDistribution,
  DirectDistributionSplit,
  FundGroup,
  FundCategory,
  FundItem,
  SharedFund,
  MortgageSettings,
  RetirementSettings,
  PaycheckRule,
  PaycheckRuleMatch,
  ReserveGroupWeight,
  ReserveCategoryConfig,
  ReservoirRule,
  ReservoirCheckSettings,
  SavingsSweepRule,
  SweepHistory,
  SweepSettings,
  ScheduleHiddenCategory,
  TransferRule,
  TransferHistory,
  YnabCategoryCache,
  YnabCategoryMonthHistoryCache,
  YnabTransactionCache,
] as const;

async function guardAgainstRealData() {
  let anyRows = false;
  for (const table of SEEDED_TABLES) {
    const rows = await db.select().from(table).limit(1);
    if (rows.length > 0) {
      anyRows = true;
      break;
    }
  }
  if (!anyRows) return;
  const [settings] = await db.select().from(AppSettings).limit(1);
  if (!settings?.localTestingEnabled) {
    fail(
      "tables already contain data and app_settings.localTestingEnabled is not true — this looks like REAL data. Nothing was deleted.",
    );
  }
}

async function wipe() {
  // Children before parents.
  await db.delete(DistributionSplit);
  await db.delete(DistributionHistory);
  await db.delete(DirectDistributionSplit);
  await db.delete(DirectDistribution);
  await db.delete(PaycheckRuleMatch);
  await db.delete(PaycheckRule);
  await db.delete(DistributionRuleConfig);
  await db.delete(FundItem);
  await db.delete(FundCategory);
  await db.delete(FundGroup);
  await db.delete(SharedFund);
  await db.delete(TransferHistory);
  await db.delete(TransferRule);
  await db.delete(SweepHistory);
  await db.delete(SweepSettings);
  await db.delete(SavingsSweepRule);
  await db.delete(ReservoirRule);
  await db.delete(ReservoirCheckSettings);
  await db.delete(ReserveCategoryConfig);
  await db.delete(ReserveGroupWeight);
  await db.delete(ScheduleHiddenCategory);
  await db.delete(Debt);
  await db.delete(MortgageSettings);
  await db.delete(RetirementSettings);
  await db.delete(CheckSettings);
  await db.delete(YnabApiCallLog);
  await db.delete(YnabCategoryCache);
  await db.delete(YnabCategoryMonthHistoryCache);
  await db.delete(YnabTransactionCache);
  await db.delete(LocalTestingCategoryGoalOverride);
  await db.delete(AppSettings); // last: it's the "looks like demo" marker
}

// ----------------------------------------------------------------- helpers ---

const d = (n: number) => Math.round(n * 1000);
const iso = (dt: Date) => dt.toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
const monthStart = (dt: Date) =>
  `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-01`;

interface Cat {
  id: string;
  name: string;
  groupId: string;
  groupName: string;
  monthlyBudget: number;
  carryIn: number;
}
const CATS: Cat[] = DEMO_GROUPS.filter((g) => !g.hidden).flatMap((g) =>
  g.categories.map((c) => ({
    id: demoId(`cat:${c.name}`),
    name: c.name,
    groupId: demoId(`group:${g.name}`),
    groupName: g.name,
    monthlyBudget: c.monthlyBudget,
    carryIn: c.carryIn,
  })),
);
const cat = (name: string): Cat => {
  const c = CATS.find((x) => x.name === name);
  if (!c) throw new Error(`Unknown demo category ${name}`);
  return c;
};
const groupId = (name: string) => demoId(`group:${name}`);

// Same "most recent Friday on/before today, step back 14 days" as the fake YNAB.
function paycheckDates(count: number): string[] {
  const t = new Date();
  const lastFri = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()));
  lastFri.setUTCDate(lastFri.getUTCDate() - ((lastFri.getUTCDay() + 2) % 7));
  return Array.from({ length: count }, (_, i) => {
    const p = new Date(lastFri);
    p.setUTCDate(p.getUTCDate() - 14 * i);
    return iso(p);
  });
}

/** Spread one paycheck across every budgeted category, proportional to its
 *  monthly budget, in whole dollars; the rounding remainder goes to Mortgage. */
function paycheckSplits(): { cat: Cat; amount: number }[] {
  const budgeted = CATS.filter((c) => c.monthlyBudget > 0);
  const totalBudget = budgeted.reduce((s, c) => s + c.monthlyBudget, 0);
  const splits = budgeted.map((c) => ({
    cat: c,
    amount: Math.floor((c.monthlyBudget * DEMO_PAYCHECK_MILLI) / totalBudget / 1000) * 1000,
  }));
  const diff = DEMO_PAYCHECK_MILLI - splits.reduce((s, x) => s + x.amount, 0);
  const mortgage = splits.find((s) => s.cat.name === "Mortgage");
  if (!mortgage) throw new Error("Mortgage category missing");
  mortgage.amount += diff;
  return splits;
}

// -------------------------------------------------------------------- main ---

/**
 * Wipes and re-seeds the demo data. Callers are responsible for the "is this
 * really a demo database" gate (the CLI checks DEMO_MODE + host confirmation;
 * the in-app reset checks DEMO_MODE). The data-looks-real guard below runs
 * either way.
 */
export async function seedDemo(database: DemoDb): Promise<void> {
  db = database;
  await guardAgainstRealData();
  console.log("Wiping seeded tables, then inserting demo data...");
  await wipe();

  // ---- app settings / check settings -------------------------------------
  await db.insert(AppSettings).values({
    localTestingEnabled: true,
    budgetOverageMultiplier: 1,
    reservesMonthsFactor: 6,
    ynabAutoRefreshEnabled: true,
    lastYnabAutoRefreshAt: null, // null => first page load refreshes from fake YNAB
    monthHistoryMonthsBack: 2,
  });
  await db.insert(CheckSettings).values({ automaticEnabled: false, frequencyMinutes: 1440 });
  await db
    .insert(ReservoirCheckSettings)
    .values({ automaticEnabled: false, frequencyMinutes: 1440 });

  // ---- paycheck rule, matches, distributions -----------------------------
  const splits = paycheckSplits();
  const [rule] = await db
    .insert(PaycheckRule)
    .values({
      name: "Acme Corp biweekly paycheck",
      payeeName: DEMO_PAYEE_NAME,
      memoPattern: "", // fake paychecks have a blank memo
      // Biweekly Fridays drift across the month, so the monthly_days matcher
      // can't express them exactly: days 8 & 23 with tolerance 8 cover 1..31.
      datePattern: { type: "monthly_days", days: [8, 23], toleranceDays: 8 },
      lookbackAmount: 45,
      lookbackUnit: "days",
      isActive: true,
      templateSplits: splits.map((s) => ({
        categoryId: s.cat.id,
        categoryGroupId: s.cat.groupId,
        categoryNameSnapshot: s.cat.name,
        amountMilliunits: s.amount,
      })),
      hiddenCategoryGroupIds: [],
      hiddenCategoryIds: [],
    })
    .returning();
  if (!rule) throw new Error("rule insert failed");

  const [pendingDate, ...doneDates] = paycheckDates(3) as [string, string, string];
  // Newest paycheck: "matched" = detected, awaiting distribution.
  await db.insert(PaycheckRuleMatch).values({
    paycheckRuleId: rule.id,
    ruleNameSnapshot: rule.name,
    payeeNameSnapshot: DEMO_PAYEE_NAME,
    ynabTransactionId: demoId(`tx:pay:${pendingDate}`),
    ynabBudgetId: DEMO_PLAN_ID,
    transactionDate: pendingDate,
    amountMilliunits: DEMO_PAYCHECK_MILLI,
    status: "matched",
    matchedAt: new Date(`${pendingDate}T15:00:00Z`),
  });

  for (const [i, date] of doneDates.entries()) {
    const when = new Date(`${date}T18:30:00Z`);
    const [match] = await db
      .insert(PaycheckRuleMatch)
      .values({
        paycheckRuleId: rule.id,
        ruleNameSnapshot: rule.name,
        payeeNameSnapshot: DEMO_PAYEE_NAME,
        ynabTransactionId: demoId(`tx:pay:${date}`),
        ynabBudgetId: DEMO_PLAN_ID,
        transactionDate: date,
        amountMilliunits: DEMO_PAYCHECK_MILLI,
        status: "distributed",
        matchedAt: when,
        processedMemo: `Processed - ${date.replaceAll("-", "")}0630PM`,
      })
      .returning();
    if (!match) throw new Error("match insert failed");
    const [hist] = await db
      .insert(DistributionHistory)
      .values({
        paycheckRuleMatchId: match.id,
        ynabBudgetId: DEMO_PLAN_ID,
        ynabMonth: monthStart(new Date(`${date}T00:00:00Z`)),
        totalAmountMilliunits: DEMO_PAYCHECK_MILLI,
        status: "applied",
        appliedAt: when,
        createdAt: when,
      })
      .returning();
    if (!hist) throw new Error("history insert failed");
    await db.insert(DistributionSplit).values(
      splits.map((s) => {
        const after = Math.max(s.cat.carryIn - s.amount * i, 0);
        return {
          distributionHistoryId: hist.id,
          ynabCategoryId: s.cat.id,
          ynabCategoryGroupId: s.cat.groupId,
          categoryNameSnapshot: s.cat.name,
          amountMilliunits: s.amount,
          balanceBeforeMilliunits: Math.max(after - s.amount, 0),
          balanceAfterMilliunits: after,
          applied: true,
          createdAt: when,
        };
      }),
    );
  }
  // DistributionRuleConfig is an unused placeholder table in the app — left empty.

  // ---- reservoir wires (Spending <- Funds) --------------------------------
  const wires: [string, string][] = [
    ["Dining Out", "Personal"],
    ["Household Supplies", "Home Repairs"],
    ["Gas & Fuel", "Car Maintenance"],
    ["Clothing", "Gifts"],
    ["Miscellaneous", "Medical"],
  ];
  await db.insert(ReservoirRule).values(
    wires.map(([sp, fu]) => ({
      spendingCategoryId: cat(sp).id,
      spendingCategoryNameSnapshot: sp,
      savingsCategoryId: cat(fu).id,
      savingsCategoryNameSnapshot: fu,
    })),
  );

  // ---- transfer rules + history (Funds -> Spending) -----------------------
  const [monthlyRule, weeklyRule] = await db
    .insert(TransferRule)
    .values([
      { name: "Monthly Funds Day", cadence: "monthly", dayOfMonth: 1, scalarPercent: 100, active: true },
      { name: "Friday top-up (paused)", cadence: "weekly", dayOfWeek: 5, scalarPercent: 50, active: false },
    ])
    .returning();
  if (!monthlyRule || !weeklyRule) throw new Error("transfer rule insert failed");

  const transferAmounts: Record<string, number> = {
    "Dining Out": d(25),
    "Household Supplies": d(20),
    "Gas & Fuel": d(35),
    Clothing: d(15),
    Miscellaneous: d(30),
  };
  const transferSplits = (applied: boolean) =>
    wires.map(([sp, fu]) => {
      const amount = transferAmounts[sp] ?? 0;
      return {
        fundsCategoryId: cat(fu).id,
        fundsCategoryName: fu,
        spendingCategoryId: cat(sp).id,
        spendingCategoryName: sp,
        amountMilliunits: amount,
        balanceBeforeMilliunits: cat(fu).carryIn,
        balanceAfterMilliunits: cat(fu).carryIn - amount,
        applied,
        appliedError: null,
      };
    });
  const transferTotal = Object.values(transferAmounts).reduce((a, b) => a + b, 0);
  const transferRows = [
    { ago: 62, status: "applied" as const },
    { ago: 31, status: "applied" as const },
    { ago: 2, status: "previewed" as const },
  ].map(({ ago, status }) => {
    const when = daysAgo(ago);
    return {
      transferRuleId: monthlyRule.id,
      ruleNameSnapshot: monthlyRule.name,
      scalarPercent: 100,
      splits: transferSplits(status === "applied"),
      totalMilliunits: transferTotal,
      ynabMonth: monthStart(when),
      status,
      appliedAt: status === "applied" ? when : null,
      createdAt: when,
    };
  });
  await db.insert(TransferHistory).values(transferRows);

  // ---- savings sweep (leftover Spending balance -> a Savings category) -----
  const sweepSources = ["Groceries", "Dining Out", "Gas & Fuel", "Household Supplies", "Clothing", "Miscellaneous"];
  await db.insert(SavingsSweepRule).values(
    sweepSources.map((sp, i) => ({
      spendingCategoryId: cat(sp).id,
      spendingCategoryNameSnapshot: sp,
      savingsCategoryId: cat(i % 2 === 0 ? "Vacation" : "New Appliances").id,
      savingsCategoryNameSnapshot: i % 2 === 0 ? "Vacation" : "New Appliances",
      sweepEnabled: i !== 5, // Miscellaneous deliberately not swept
    })),
  );
  await db.insert(SweepSettings).values({
    enabled: true,
    targetGroupName: "Spending",
    cadence: "monthly",
    dayOfMonth: 28,
  });
  const sweepRows = [58, 30].map((ago, k) => {
    const when = daysAgo(ago);
    const sp = sweepSources.slice(0, 5).map((name, i) => {
      const amount = d(8 + ((i * 7 + k * 5) % 22));
      const sav = i % 2 === 0 ? "Vacation" : "New Appliances";
      return {
        spendingCategoryId: cat(name).id,
        spendingCategoryName: name,
        savingsCategoryId: cat(sav).id,
        savingsCategoryName: sav,
        amountMilliunits: amount,
        balanceBeforeMilliunits: cat(sav).carryIn - amount * (k + 1),
        balanceAfterMilliunits: cat(sav).carryIn - amount * k,
        spendingBalanceBeforeMilliunits: cat(name).carryIn + amount,
        applied: true,
        appliedError: null,
      };
    });
    return {
      splits: sp,
      totalMilliunits: sp.reduce((s, x) => s + x.amountMilliunits, 0),
      ynabMonth: monthStart(when),
      status: "applied" as const,
      appliedAt: when,
      createdAt: when,
    };
  });
  await db.insert(SweepHistory).values(sweepRows);

  // ---- reserves (Emergency section config) ---------------------------------
  const reserveGroups: [string, number, number][] = [
    // [group, weight %, priority rank]
    ["Bills", 55, 0],
    ["Credit Card Payments", 5, 1],
    ["Subscriptions", 5, 2],
    ["Spending", 25, 3],
    ["Funds", 10, 4],
  ];
  await db.insert(ReserveGroupWeight).values(
    reserveGroups.map(([name, weightPercent, priorityRank]) => ({
      categoryGroupId: groupId(name),
      groupNameSnapshot: name,
      weightPercent,
      hidden: false,
      priorityRank,
    })),
  );
  const reserveCats = CATS.filter((c) =>
    ["Bills", "Subscriptions", "Spending"].includes(c.groupName),
  );
  await db.insert(ReserveCategoryConfig).values(
    reserveCats.map((c, i) => ({
      categoryId: c.id,
      categoryGroupId: c.groupId,
      categoryNameSnapshot: c.name,
      monthlyAmountMilliunits: c.monthlyBudget,
      hidden: false,
      priorityRank: i,
    })),
  );

  // ---- schedule page ---------------------------------------------------------
  await db.insert(ScheduleHiddenCategory).values(
    ["Music", "Cloud Storage"].map((n) => ({
      categoryId: cat(n).id,
      categoryGroupId: cat(n).groupId,
      categoryNameSnapshot: n,
    })),
  );

  // ---- debt -------------------------------------------------------------------
  await db.insert(Debt).values([
    {
      name: "Everyday Visa",
      debtType: "credit_card",
      source: "ynab_account",
      ynabAccountId: demoId("acct:Everyday Visa"),
      manualBalance: 1384,
      annualRatePercent: 22.9,
      minimumPayment: 40,
      originalAmount: 0,
      dueDay: 21,
    },
    {
      name: "Store Card",
      debtType: "store_finance",
      source: "ynab_account",
      ynabAccountId: demoId("acct:Store Card"),
      manualBalance: 212,
      annualRatePercent: 26.99,
      minimumPayment: 25,
      originalAmount: 0,
      dueDay: 8,
    },
    {
      name: "Auto Loan",
      debtType: "personal_loan",
      source: "manual",
      manualBalance: 9840,
      annualRatePercent: 5.9,
      minimumPayment: 355,
      originalAmount: 18500,
      openedDate: iso(daysAgo(30 * 22)),
      dueDay: 12,
      notes: "Demo data — 60-month auto loan.",
    },
    {
      name: "Mortgage",
      debtType: "mortgage",
      source: "mortgage",
      manualBalance: 248000,
      annualRatePercent: 6.1,
      minimumPayment: 1510,
      originalAmount: 252000,
      openedDate: iso(daysAgo(30 * 13)),
      dueDay: 1,
    },
  ]);

  // ---- mortgage ----------------------------------------------------------------
  await db.insert(MortgageSettings).values({
    homePrice: 315000,
    homeValue: 338000,
    downPayment: 63000,
    currentBalance: 248000,
    originalLoanAmount: 252000,
    annualRatePercent: 6.1,
    remainingYears: 28.9, // 30yr loan, ~13 months in
    extraMonthlyPayment: 0,
    monthlyPmi: 0, // 20% down
    pmiRemovalEnabled: true,
    pmiRemovalLtvPercent: 78,
    targetPayoffYears: 24,
    annualPropertyTax: 2700,
    annualHomeInsurance: 1500,
  });

  // ---- retirement calculator ---------------------------------------------------
  await db.insert(RetirementSettings).values({
    currentAge: 38,
    retirementAge: 65,
    desiredAnnualIncome: 54000,
    otherAnnualIncome: 24000, // e.g. Social Security, today's dollars
    expectedReturnPercent: 6.5,
    inflationPercent: 2.5,
    withdrawalRatePercent: 4,
    monthlyContribution: null, // null = use the Retirement goal's monthly amount
  });

  // ---- fund exchange -------------------------------------------------------------
  // Shared funds mirror the "Savings" YNAB group (see syncSharedFundsFromYnab);
  // the app re-syncs name/balance from the cache on read.
  const gTravel = crypto.randomUUID();
  const gHome = crypto.randomUUID();
  const gTech = crypto.randomUUID();
  const cBeach = crypto.randomUUID();
  const cApp = crypto.randomUUID();
  const cCar = crypto.randomUUID();
  const cDesk = crypto.randomUUID();
  await db.insert(FundGroup).values([
    { id: gTravel, name: "Travel", colorIndex: 0, priorityRank: 0 },
    { id: gHome, name: "Home", colorIndex: 1, priorityRank: 1 },
    { id: gTech, name: "Tech", colorIndex: 2, priorityRank: 2 },
  ]);
  await db.insert(FundCategory).values([
    { id: cBeach, groupId: gTravel, name: "Beach Week", colorIndex: 0, bundle: true, priorityRank: 0 },
    { id: cApp, groupId: gHome, name: "Appliances", colorIndex: 1, oneItem: true, priorityRank: 1 },
    { id: cCar, groupId: null, name: "Car Replacement", colorIndex: 3, priorityRank: 2 },
    { id: cDesk, groupId: gTech, name: "Home Office", colorIndex: 2, priorityRank: 3 },
  ]);

  const [vacation, appliances, carRepl] = (["Vacation", "New Appliances", "Car Replacement"] as const).map(
    (n) => ({ id: crypto.randomUUID(), cat: cat(n) }),
  ) as [
    { id: string; cat: Cat },
    { id: string; cat: Cat },
    { id: string; cat: Cat },
  ];
  await db.insert(SharedFund).values([
    {
      id: vacation.id,
      name: "Vacation",
      amountMilliunits: vacation.cat.carryIn + vacation.cat.monthlyBudget,
      ynabCategoryId: vacation.cat.id,
      applyToAll: false,
      groupIds: [gTravel],
      categoryIds: [],
      priorityRank: 0,
    },
    {
      id: appliances.id,
      name: "New Appliances",
      amountMilliunits: appliances.cat.carryIn + appliances.cat.monthlyBudget,
      ynabCategoryId: appliances.cat.id,
      applyToAll: false,
      groupIds: [gHome],
      categoryIds: [],
      groupLimits: { [gHome]: { type: "percent", value: 80 } },
      priorityRank: 1,
    },
    {
      id: carRepl.id,
      name: "Car Replacement",
      amountMilliunits: carRepl.cat.carryIn + carRepl.cat.monthlyBudget,
      ynabCategoryId: carRepl.cat.id,
      applyToAll: false,
      groupIds: [],
      categoryIds: [cCar],
      priorityRank: 2,
    },
  ]);

  type Item = {
    categoryId: string;
    name: string;
    notes?: string;
    price: number;
    splits?: Record<string, number>;
  };
  const items: Item[] = [
    { categoryId: cBeach, name: "Flights (2 adults)", price: d(1400), splits: { [vacation.id]: d(1400) } },
    { categoryId: cBeach, name: "Beachfront hotel, 6 nights", price: d(1900), splits: { [vacation.id]: d(600) } },
    { categoryId: cBeach, name: "Rental car", price: d(380) },
    { categoryId: cApp, name: "Dishwasher", price: d(850), splits: { [appliances.id]: d(850) } },
    { categoryId: cApp, name: "Washer + dryer set", price: d(1600), splits: { [appliances.id]: d(300) } },
    { categoryId: cApp, name: "Refrigerator", price: d(2100) },
    { categoryId: cCar, name: "Used hatchback (down payment)", price: d(6000), splits: { [carRepl.id]: d(4200) } },
    { categoryId: cDesk, name: "Standing desk", price: d(520) },
    { categoryId: cDesk, name: "Ergonomic chair", price: d(430) },
    { categoryId: cDesk, name: "27-inch monitor", price: d(310), notes: "4K, USB-C" },
  ];
  await db.insert(FundItem).values(
    items.map((it, i) => {
      const splits = it.splits ? Object.fromEntries(Object.entries(it.splits).filter(([, v]) => v > 0)) : undefined;
      const total = splits ? Object.values(splits).reduce((a, b) => a + b, 0) : null;
      return {
        categoryId: it.categoryId,
        name: it.name,
        notes: it.notes ?? null,
        priceMilliunits: it.price,
        dedicatedFundSplits: splits && Object.keys(splits).length > 0 ? splits : null,
        dedicatedFundsMilliunits: total,
        priorityRank: i,
        selectedForPurchase: i === 3,
      };
    }),
  );

  console.log("Done. Seeded: app settings, paycheck rule + 3 matches (1 pending, 2 distributed),");
  console.log("  distributions, reservoir wires, transfers, sweeps, reserves, schedule, debt,");
  console.log("  mortgage, fund exchange. YNAB cache tables emptied (app refreshes from fake YNAB).");
}

