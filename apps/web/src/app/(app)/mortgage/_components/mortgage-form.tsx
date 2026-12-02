"use client";

import { useState } from "react";

import { Button } from "@coinsorter/ui/button";

import {
  computeMonthlyPayment,
  extraPaymentForTargetPayoff,
} from "../_lib/amortization";
import { formatUsdPrecise } from "../_lib/format";
import { input as inputClass, label as labelClass } from "../_lib/styles";

export interface MortgageFormState {
  homePrice: number;
  homeValue: number;
  downPayment: number;
  currentBalance: number;
  originalLoanAmount: number;
  annualRatePercent: number;
  remainingYears: number;
  extraMonthlyPayment: number;
  monthlyPmi: number;
  pmiRemovalEnabled: boolean;
  pmiRemovalLtvPercent: number;
  targetPayoffYears: number;
  annualPropertyTax: number;
  annualHomeInsurance: number;
}

function NumberField({
  label: fieldLabel,
  value,
  onChange,
  min = 0,
  step = 1,
  prefix,
  suffix,
  hint,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
  step?: number;
  prefix?: string;
  suffix?: string;
  hint?: string;
}) {
  // A native number input can't show a trailing ".00" while its live value
  // is a plain JS number (numbers carry no decimal-place info) — so a `$`
  // field only gets the two-decimal treatment while NOT focused (on load,
  // and after blur). While the user is actively typing, it shows the raw
  // number as usual so keystrokes aren't fought mid-edit.
  const [focused, setFocused] = useState(false);
  const displayValue =
    !focused && prefix === "$" && Number.isFinite(value)
      ? value.toFixed(2)
      : Number.isFinite(value)
        ? value
        : "";

  return (
    <label className="flex flex-col gap-1">
      <span className={`${labelClass} pl-3`}>{fieldLabel}</span>
      <span className="relative pl-6">
        {prefix && (
          <span className="text-muted-foreground pointer-events-none absolute inset-y-0 left-9 flex items-center text-sm">
            {prefix}
          </span>
        )}
        <input
          type="number"
          className={`${inputClass} ${prefix ? "pl-6" : ""} ${suffix ? "pr-8" : ""}`}
          value={displayValue}
          onChange={(e) =>
            onChange(e.target.value === "" ? 0 : Number(e.target.value))
          }
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          min={min}
          step={step}
        />
        {suffix && (
          <span className="text-muted-foreground pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm">
            {suffix}
          </span>
        )}
      </span>
      {hint && (
        <span className="text-muted-foreground pl-6 text-xs whitespace-nowrap">{hint}</span>
      )}
    </label>
  );
}

interface SectionProps {
  values: MortgageFormState;
  onChange: (patch: Partial<MortgageFormState>) => void;
}

interface PurchaseSectionProps extends SectionProps {
  /** Status line + lookup link rendered under the Home value field. */
  homeValueNote?: React.ReactNode;
}

export function PurchaseSection({ values, onChange, homeValueNote }: PurchaseSectionProps) {
  // Purchase-time math only (price vs. down payment) — deliberately not
  // `values.originalLoanAmount`, which the Loan section lets the user
  // override independently of this price/down-payment relationship.
  const impliedLoanAmount = Math.max(0, values.homePrice - values.downPayment);
  const downPaymentPercent =
    values.homePrice > 0 ? (values.downPayment / values.homePrice) * 100 : 0;
  const originationLtvPercent =
    values.homePrice > 0 ? (impliedLoanAmount / values.homePrice) * 100 : 0;

  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold tracking-wide uppercase whitespace-nowrap">
        Home
      </h2>
      <NumberField
        label="Home price"
        value={values.homePrice}
        onChange={(n) => onChange({ homePrice: n })}
        prefix="$"
        step={1000}
      />
      <NumberField
        label="Home value"
        value={values.homeValue}
        onChange={(n) => onChange({ homeValue: n })}
        prefix="$"
        step={1000}
      />
      {homeValueNote}
      <NumberField
        label="Down payment"
        value={values.downPayment}
        onChange={(n) => onChange({ downPayment: n })}
        prefix="$"
        step={1000}
        hint={`${downPaymentPercent.toFixed(1)}% down — ${originationLtvPercent.toFixed(1)}% LTV${originationLtvPercent <= 80 ? " (no PMI)" : ""}`}
      />
    </div>
  );
}

export function LoanSection({ values, onChange }: SectionProps) {
  const monthlyRate = values.annualRatePercent / 100 / 12;
  const scheduledMonths = Math.max(1, Math.round(values.remainingYears * 12));
  const scheduledPayment = computeMonthlyPayment(
    values.currentBalance,
    monthlyRate,
    scheduledMonths,
  );
  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold tracking-wide uppercase whitespace-nowrap">
        Loan
      </h2>
      <NumberField
        label="Current balance"
        value={values.currentBalance}
        onChange={(n) => onChange({ currentBalance: n })}
        prefix="$"
        step={100}
      />
      <NumberField
        label="Original amount"
        value={values.originalLoanAmount}
        onChange={(n) => onChange({ originalLoanAmount: n })}
        prefix="$"
        step={1000}
      />
      <NumberField
        label="Interest rate"
        value={values.annualRatePercent}
        onChange={(n) => onChange({ annualRatePercent: n })}
        suffix="%"
        step={0.05}
      />
      <NumberField
        label="Remaining term"
        value={values.remainingYears}
        onChange={(n) => onChange({ remainingYears: n })}
        suffix="yrs"
        step={1}
      />
      <p className="text-muted-foreground pl-3 text-xs whitespace-nowrap">
        P&amp;I payment: <span className="font-medium">{formatUsdPrecise(scheduledPayment)}</span>/mo
      </p>
    </div>
  );
}

export function PmiSection({ values, onChange }: SectionProps) {
  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold tracking-wide uppercase whitespace-nowrap">
        PMI
      </h2>
      <NumberField
        label="Monthly PMI"
        value={values.monthlyPmi}
        onChange={(n) => onChange({ monthlyPmi: n })}
        prefix="$"
        step={5}
      />
      <label className="flex items-center gap-2 pl-3 text-sm">
        <input
          type="checkbox"
          checked={values.pmiRemovalEnabled}
          onChange={(e) => onChange({ pmiRemovalEnabled: e.target.checked })}
        />
        Auto-drop PMI at LTV threshold
      </label>
      {values.pmiRemovalEnabled && (
        <NumberField
          label="PMI removal threshold"
          value={values.pmiRemovalLtvPercent}
          onChange={(n) => onChange({ pmiRemovalLtvPercent: n })}
          suffix="% LTV"
          step={1}
        />
      )}
    </div>
  );
}

export function EscrowSection({ values, onChange }: SectionProps) {
  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold tracking-wide uppercase whitespace-nowrap">
        Escrow
      </h2>
      <NumberField
        label="Annual property tax"
        value={values.annualPropertyTax}
        onChange={(n) => onChange({ annualPropertyTax: n })}
        prefix="$"
        step={100}
      />
      <NumberField
        label="Annual homeowners insurance"
        value={values.annualHomeInsurance}
        onChange={(n) => onChange({ annualHomeInsurance: n })}
        prefix="$"
        step={50}
      />
    </div>
  );
}

export function SpeculateSection({ values, onChange }: SectionProps) {
  const monthlyRate = values.annualRatePercent / 100 / 12;
  const scheduledMonths = Math.max(1, Math.round(values.remainingYears * 12));
  const targetMonths = Math.max(1, Math.round(values.targetPayoffYears * 12));
  const extraNeededForTarget = extraPaymentForTargetPayoff(
    values.currentBalance,
    monthlyRate,
    scheduledMonths,
    targetMonths,
  );

  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold tracking-wide uppercase whitespace-nowrap">
        Speculate
      </h2>
      <NumberField
        label="Extra monthly payment"
        value={values.extraMonthlyPayment}
        onChange={(n) => onChange({ extraMonthlyPayment: n })}
        prefix="$"
        step={25}
      />

      <NumberField
        label="Or target a payoff time"
        value={values.targetPayoffYears}
        onChange={(n) => onChange({ targetPayoffYears: n })}
        suffix="yrs"
        step={1}
      />
      <p className="text-muted-foreground pl-6 text-xs whitespace-nowrap">
        Requires{" "}
        <span className="font-medium">
          {formatUsdPrecise(extraNeededForTarget)}
        </span>{" "}
        extra/mo
      </p>
      <Button
        size="sm"
        className="ml-6 h-auto max-w-[calc(100%-1.5rem)] py-2 whitespace-normal"
        onClick={() =>
          onChange({
            extraMonthlyPayment: Math.round(extraNeededForTarget),
          })
        }
      >
        Use this as extra payment
      </Button>
    </div>
  );
}
