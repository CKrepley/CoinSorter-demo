"use client";

import type { PayoffResult } from "../_lib/amortization";
import { monthsFromNowDate, monthsToYearsLabel } from "../_lib/amortization";
import { formatUsdPrecise } from "../_lib/format";

function Stat({
  label,
  baseline,
  scenario,
}: {
  label: string;
  baseline: string;
  scenario: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-muted-foreground text-xs tracking-wide uppercase">{label}</span>
      <div className="flex items-baseline gap-2 whitespace-nowrap">
        <span className="text-muted-foreground text-sm line-through decoration-1">{baseline}</span>
        <span className="text-green-600 font-semibold">{scenario}</span>
      </div>
    </div>
  );
}

function payoffDateLabel(result: PayoffResult): string {
  if (result.neverPaysOff) return "Never";
  return monthsFromNowDate(result.payoffMonths).toLocaleDateString(undefined, {
    month: "short",
    year: "numeric",
  });
}

function payoffTimeLabel(result: PayoffResult): string {
  return result.neverPaysOff ? "Never pays off" : monthsToYearsLabel(result.payoffMonths);
}

function changeSummary(baseline: PayoffResult, scenario: PayoffResult): string {
  if (scenario.neverPaysOff) {
    return "At this payment, the balance never reaches $0 — the payment doesn't cover the interest that accrues each month.";
  }
  if (baseline.neverPaysOff) {
    return `The minimum-only payment never pays this off; your changes bring it to a payoff date, spending ${formatUsdPrecise(scenario.totalInterest)} in interest total.`;
  }
  const monthsSaved = baseline.payoffMonths - scenario.payoffMonths;
  const interestSaved = Math.max(0, baseline.totalInterest - scenario.totalInterest);
  const soonerLabel = monthsSaved > 0 ? `${monthsToYearsLabel(monthsSaved)} sooner` : "no sooner";
  return `You'd pay it off ${soonerLabel}, saving ${formatUsdPrecise(interestSaved)} in interest.`;
}

export function PayoffSummary({
  baseline,
  scenario,
}: {
  baseline: PayoffResult;
  scenario: PayoffResult;
}) {
  return (
    <div className="grid grid-cols-2 gap-4">
      <Stat label="Payoff date" baseline={payoffDateLabel(baseline)} scenario={payoffDateLabel(scenario)} />
      <Stat label="Payoff time" baseline={payoffTimeLabel(baseline)} scenario={payoffTimeLabel(scenario)} />
      <Stat
        label="Total interest"
        baseline={formatUsdPrecise(baseline.totalInterest)}
        scenario={formatUsdPrecise(scenario.totalInterest)}
      />

      <div className="col-span-2 flex flex-col gap-1">
        <span className="text-muted-foreground text-xs tracking-wide uppercase">
          If you make these changes
        </span>
        <p className={`text-sm ${scenario.neverPaysOff ? "text-destructive" : ""}`}>
          {changeSummary(baseline, scenario)}
        </p>
      </div>
    </div>
  );
}
