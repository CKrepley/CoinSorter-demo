"use client";

import type { AmortizationResult } from "../_lib/amortization";
import { monthsFromNowDate, monthsToYearsLabel } from "../_lib/amortization";
import { formatUsdPrecise } from "../_lib/format";

function Stat({
  label,
  baseline,
  scenario,
  positiveIsGood = true,
}: {
  label: string;
  baseline: string;
  scenario: string;
  positiveIsGood?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-muted-foreground text-xs tracking-wide uppercase">
        {label}
      </span>
      <div className="flex items-baseline gap-2 whitespace-nowrap">
        <span className="text-muted-foreground text-sm line-through decoration-1">
          {baseline}
        </span>
        <span
          className={`font-semibold ${positiveIsGood ? "text-green-600" : ""}`}
        >
          {scenario}
        </span>
      </div>
    </div>
  );
}

export function PayoffSummary({
  baseline,
  scenario,
}: {
  baseline: AmortizationResult;
  scenario: AmortizationResult;
}) {
  const monthsSaved = baseline.payoffMonths - scenario.payoffMonths;
  const interestSaved = baseline.totalInterest - scenario.totalInterest;
  const pmiSaved = baseline.totalPmi - scenario.totalPmi;

  return (
    <div className="grid grid-cols-2 gap-4">
      <Stat
        label="Payoff date"
        baseline={monthsFromNowDate(baseline.payoffMonths).toLocaleDateString(
          undefined,
          { month: "short", year: "numeric" },
        )}
        scenario={monthsFromNowDate(scenario.payoffMonths).toLocaleDateString(
          undefined,
          { month: "short", year: "numeric" },
        )}
      />
      <Stat
        label="Payoff time"
        baseline={monthsToYearsLabel(baseline.payoffMonths)}
        scenario={monthsToYearsLabel(scenario.payoffMonths)}
      />
      <Stat
        label="Total interest"
        baseline={formatUsdPrecise(baseline.totalInterest)}
        scenario={formatUsdPrecise(scenario.totalInterest)}
      />
      <Stat
        label="Total PMI paid"
        baseline={formatUsdPrecise(baseline.totalPmi)}
        scenario={formatUsdPrecise(scenario.totalPmi)}
      />

      <div className="col-span-2 flex flex-col gap-1">
        <span className="text-muted-foreground text-xs tracking-wide uppercase">
          If you make these changes
        </span>
        <p className="text-sm">
          You'd pay it off{" "}
          <span className="font-semibold text-green-600">
            {monthsSaved > 0 ? monthsToYearsLabel(monthsSaved) : "no"} sooner
          </span>
          , saving{" "}
          <span className="font-semibold text-green-600">
            {formatUsdPrecise(Math.max(0, interestSaved + pmiSaved))}
          </span>{" "}
          in interest and PMI combined.
        </p>
      </div>
    </div>
  );
}
