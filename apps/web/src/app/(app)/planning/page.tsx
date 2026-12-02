"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { Skeleton } from "@coinsorter/ui/skeleton";

import { useTRPC } from "~/trpc/react";
import { DebtFocusWidget } from "../debt/_components/debt-focus-widget";
import { DebtList } from "../debt/_components/debt-list";
import { MultiDebtPlanner } from "../debt/_components/multi-debt-planner";
import { AccountTypesReference } from "../savings/_components/account-types-reference";
import { GrowthCalculator } from "../savings/_components/growth-calculator";

type PlanningTab = "savings" | "debt";

const TABS: [PlanningTab, string][] = [
  ["savings", "Savings"],
  ["debt", "Debt"],
];

function SavingsPlanning() {
  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">Account Types</h2>
        <p className="text-muted-foreground text-sm">
          Reference list of savings & investment account containers, grouped
          by risk tier.
        </p>
        <div className="animate-in fade-in-0 duration-300">
          <AccountTypesReference />
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">Savings Growth Calculator</h2>
        <p className="text-muted-foreground text-sm">
          Project how a savings or investment balance grows over time with
          recurring contributions, compounding, fees, and inflation.
        </p>
        <div className="animate-in fade-in-0 duration-300">
          <GrowthCalculator />
        </div>
      </section>
    </div>
  );
}

function DebtPlanning() {
  const trpc = useTRPC();
  const debts = useQuery(trpc.debt.list.queryOptions());
  const [focusedDebtId, setFocusedDebtId] = useState<string | null>(null);

  const focusedDebt =
    debts.data?.find((d) => d.id === focusedDebtId) ?? debts.data?.[0] ?? null;

  if (debts.isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  return (
    <div className="animate-in fade-in-0 flex flex-col gap-8 duration-300">
      <DebtList
        focusedDebtId={focusedDebt?.id ?? null}
        onFocus={setFocusedDebtId}
      />
      <DebtFocusWidget key={focusedDebt?.id ?? "none"} debt={focusedDebt} />
      <MultiDebtPlanner debts={debts.data ?? []} />
    </div>
  );
}

/** Development → Planning: the old Savings and Debt pages, combined under one
 * route. `/savings` and `/debt` redirect here (`#savings` / `#debt`). */
export default function PlanningPage() {
  const [tab, setTab] = useState<PlanningTab>("savings");

  useEffect(() => {
    const apply = () => {
      const hash = window.location.hash.slice(1);
      if (hash === "savings" || hash === "debt") setTab(hash);
    };
    apply();
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
  }, []);

  function select(next: PlanningTab) {
    setTab(next);
    window.history.replaceState(null, "", `#${next}`);
  }

  return (
    <main className="container mx-auto flex max-w-[1500px] flex-col gap-6 px-4 py-8">
      <div role="tablist" aria-label="Planning" className="flex gap-1 border-b">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => select(id)}
            className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
              tab === id
                ? "border-primary text-foreground font-semibold"
                : "text-muted-foreground hover:text-foreground border-transparent"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "savings" ? <SavingsPlanning /> : <DebtPlanning />}
    </main>
  );
}
