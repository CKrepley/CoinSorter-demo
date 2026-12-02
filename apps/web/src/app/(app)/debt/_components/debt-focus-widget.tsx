"use client";

import { useMemo, useState } from "react";

import type { RouterOutputs } from "@coinsorter/api";

import { simulateDebtPayoff } from "../_lib/amortization";
import { formatUsdPrecise } from "../_lib/format";
import { card, input as inputClass, label as labelClass } from "../_lib/styles";
import { PayoffChart } from "./payoff-chart";
import { PayoffSummary } from "./payoff-summary";

type Debt = RouterOutputs["debt"]["list"][number];

/**
 * The single-debt "in focus" widget — mirrors `/mortgage/page.tsx`'s
 * knob → dual-simulate → chart + summary composition, scoped to whichever
 * debt is currently focused in `DebtList`. Deliberately just one knob
 * (extra monthly payment), not also a "target a payoff date" reverse-solve
 * like the Mortgage page's Speculate section — a mortgage has a defined
 * scheduled term to reverse-solve against; a revolving balance like a
 * credit card doesn't, so "target months" would need an arbitrary
 * assumption instead of a real one.
 *
 * The caller keys this component on `debt?.id` (see `debt/page.tsx`) so a
 * newly-focused debt fully remounts it — the extra-payment knob resets for
 * free via fresh `useState`, no effect needed to "sync" it back to 0.
 */
export function DebtFocusWidget({ debt }: { debt: Debt | null }) {
  const [extraMonthlyPayment, setExtraMonthlyPayment] = useState(0);

  const results = useMemo(() => {
    if (!debt) return null;
    const shared = {
      currentBalance: debt.effectiveBalance,
      annualRatePercent: debt.annualRatePercent,
      minimumPayment: debt.minimumPayment,
    };
    return {
      baseline: simulateDebtPayoff({ ...shared, extraMonthlyPayment: 0 }),
      scenario: simulateDebtPayoff({ ...shared, extraMonthlyPayment }),
    };
  }, [debt, extraMonthlyPayment]);

  if (!debt) {
    return (
      <div className={`${card} p-4`}>
        <p className="text-muted-foreground text-sm">
          Pick a debt above and click "Focus" to plan its payoff.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">{debt.name} — Payoff Plan</h2>
      <div className={`${card} flex flex-wrap items-end gap-4 p-4`}>
        <div className="flex flex-col gap-1">
          <span className={labelClass}>Balance</span>
          <span className="text-sm">{formatUsdPrecise(debt.effectiveBalance)}</span>
        </div>
        <div className="flex flex-col gap-1">
          <span className={labelClass}>APR</span>
          <span className="text-sm">{debt.annualRatePercent}%</span>
        </div>
        <div className="flex flex-col gap-1">
          <span className={labelClass}>Minimum payment</span>
          <span className="text-sm">{formatUsdPrecise(debt.minimumPayment)}/mo</span>
        </div>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>Extra monthly payment</span>
          <span className="relative">
            <span className="text-muted-foreground pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm">
              $
            </span>
            <input
              type="number"
              className={`${inputClass} w-40 pl-6`}
              value={extraMonthlyPayment}
              onChange={(e) => setExtraMonthlyPayment(Number(e.target.value))}
              min={0}
              step={10}
            />
          </span>
        </label>
      </div>

      {results && (
        <div className="grid gap-4 lg:grid-cols-[3fr_1fr]">
          <div className={`${card} p-4`}>
            <PayoffChart
              baseline={results.baseline}
              scenario={results.scenario}
              baselineLabel="Minimum payment only"
              scenarioLabel="With extra payment"
              ariaLabel={`${debt.name} payoff balance over time`}
            />
          </div>
          <div className={`${card} p-4`}>
            <PayoffSummary baseline={results.baseline} scenario={results.scenario} />
          </div>
        </div>
      )}
    </div>
  );
}
