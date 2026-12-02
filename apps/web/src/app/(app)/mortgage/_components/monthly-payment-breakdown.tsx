"use client";

import type { MortgageFormState } from "./mortgage-form";
import { formatUsdPrecise } from "../_lib/format";

function Row({
  label,
  value,
  muted = false,
}: {
  label: string;
  value: string;
  muted?: boolean;
}) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className={muted ? "text-muted-foreground" : ""}>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

/**
 * Today's real monthly outlay — principal & interest plus PMI (if currently
 * active) plus escrow (tax + insurance). Distinct from the payoff
 * chart/summary, which only tracks what actually pays down the loan; taxes
 * and insurance never touch principal.
 */
export function MonthlyPaymentBreakdown({
  values,
  scheduledPayment,
  pmiActiveToday,
}: {
  values: MortgageFormState;
  scheduledPayment: number;
  pmiActiveToday: boolean;
}) {
  const monthlyTax = values.annualPropertyTax / 12;
  const monthlyInsurance = values.annualHomeInsurance / 12;
  const pmi = pmiActiveToday ? values.monthlyPmi : 0;
  const baseTotal = scheduledPayment + pmi + monthlyTax + monthlyInsurance;
  const scenarioTotal = baseTotal + values.extraMonthlyPayment;

  return (
    <div className="flex flex-col gap-1.5">
      <h2 className="mb-0.5 text-sm font-semibold tracking-wide uppercase">
        Monthly payment today
      </h2>
      <Row
        label="Principal & interest"
        value={formatUsdPrecise(scheduledPayment)}
      />
      <Row
        label="PMI"
        value={pmiActiveToday ? formatUsdPrecise(values.monthlyPmi) : "—"}
        muted={!pmiActiveToday}
      />
      <Row label="Property tax (escrow)" value={formatUsdPrecise(monthlyTax)} />
      <Row
        label="Homeowners insurance (escrow)"
        value={formatUsdPrecise(monthlyInsurance)}
      />
      <div className="mt-1 border-t pt-2">
        <Row label="Total" value={formatUsdPrecise(baseTotal)} />
      </div>
      {values.extraMonthlyPayment > 0 && (
        <>
          <Row
            label="Extra principal payment"
            value={`+ ${formatUsdPrecise(values.extraMonthlyPayment)}`}
            muted
          />
          <div className="border-t pt-2">
            <Row
              label="Total with extra payment"
              value={formatUsdPrecise(scenarioTotal)}
            />
          </div>
        </>
      )}
    </div>
  );
}
