"use client";

import { useMemo, useState } from "react";

import type { RouterOutputs } from "@coinsorter/api";

import type { DebtStrategy } from "../_lib/amortization";
import {
  combinedSeries,
  monthsFromNowDate,
  simulateMultiDebtPayoff,
} from "../_lib/amortization";
import { formatUsdPrecise } from "../_lib/format";
import { card, input as inputClass, label as labelClass } from "../_lib/styles";
import { PayoffChart } from "./payoff-chart";
import { PayoffSummary } from "./payoff-summary";

type Debt = RouterOutputs["debt"]["list"][number];

/**
 * Combined snowball/avalanche planner across every debt at once — new,
 * with no single-debt equivalent (the Mortgage page only ever deals with
 * one loan). Baseline (extra budget = $0) vs. scenario (the knob's value)
 * reuses `PayoffChart`/`PayoffSummary` via `combinedSeries`, which collapses
 * the multi-debt simulation's per-debt timeline into one summed-balance
 * line, same shape those two components already render for a single debt.
 */
export function MultiDebtPlanner({ debts }: { debts: Debt[] }) {
  const [strategy, setStrategy] = useState<DebtStrategy>("avalanche");
  const [extraMonthlyBudget, setExtraMonthlyBudget] = useState(0);

  const snapshots = useMemo(
    () =>
      debts.map((d) => ({
        id: d.id,
        name: d.name,
        balance: d.effectiveBalance,
        annualRatePercent: d.annualRatePercent,
        minimumPayment: d.minimumPayment,
      })),
    [debts],
  );

  const { baseline, scenario } = useMemo(
    () => ({
      baseline: simulateMultiDebtPayoff(snapshots, strategy, 0),
      scenario: simulateMultiDebtPayoff(snapshots, strategy, extraMonthlyBudget),
    }),
    [snapshots, strategy, extraMonthlyBudget],
  );

  if (debts.length === 0) {
    return (
      <div className={`${card} p-4`}>
        <p className="text-muted-foreground text-sm">
          Add a debt above to plan a combined payoff strategy.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Combined Payoff Planner</h2>

      <div className={`${card} flex flex-wrap items-end gap-4 p-4`}>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>Strategy</span>
          <select
            className="border-input bg-background rounded-md border px-3 py-2 text-sm"
            value={strategy}
            onChange={(e) => setStrategy(e.target.value as DebtStrategy)}
          >
            <option value="avalanche">Avalanche (highest APR first)</option>
            <option value="snowball">Snowball (lowest balance first)</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>Extra monthly budget</span>
          <span className="relative">
            <span className="text-muted-foreground pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm">
              $
            </span>
            <input
              type="number"
              className={`${inputClass} w-40 pl-6`}
              value={extraMonthlyBudget}
              onChange={(e) => setExtraMonthlyBudget(Math.max(0, Number(e.target.value)))}
              min={0}
              step={25}
            />
          </span>
        </label>
      </div>

      <div className="grid gap-4 lg:grid-cols-[3fr_1fr]">
        <div className={`${card} p-4`}>
          <PayoffChart
            baseline={combinedSeries(baseline)}
            scenario={combinedSeries(scenario)}
            baselineLabel="Minimums only"
            scenarioLabel="With extra budget"
            ariaLabel="Combined debt balance over time"
          />
        </div>
        <div className={`${card} p-4`}>
          <PayoffSummary baseline={combinedSeries(baseline)} scenario={combinedSeries(scenario)} />
        </div>
      </div>

      <div className={`${card} overflow-x-auto p-4`}>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-muted-foreground text-left text-xs uppercase">
              <th className="pb-2">Order</th>
              <th className="pb-2">Debt</th>
              <th className="pb-2 text-right">Balance</th>
              <th className="pb-2 text-right">APR</th>
              <th className="pb-2 text-right">Payoff date</th>
            </tr>
          </thead>
          <tbody>
            {scenario.order.map((d, i) => {
              const month = scenario.payoffMonthById.get(d.id);
              return (
                <tr key={d.id} className="border-t">
                  <td className="py-1.5">{i + 1}</td>
                  <td className="py-1.5">{d.name}</td>
                  <td className="py-1.5 text-right">{formatUsdPrecise(d.balance)}</td>
                  <td className="py-1.5 text-right">{d.annualRatePercent}%</td>
                  <td className="py-1.5 text-right">
                    {month == null
                      ? "Never"
                      : monthsFromNowDate(month).toLocaleDateString(undefined, {
                          month: "short",
                          year: "numeric",
                        })}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
