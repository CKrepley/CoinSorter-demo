"use client";

import { useState } from "react";

import { Input } from "@coinsorter/ui/input";

import type { Frequency, GrowthInputs } from "../_lib/growth-projection";
import {
  FREQUENCY_OPTIONS,
  formatDollars,
  projectTimeline,
} from "../_lib/growth-projection";

const card = "rounded-xl border bg-card shadow-sm";

const FREQUENCY_LABELS: Record<Frequency, string> = {
  daily: "Daily",
  weekly: "Weekly",
  biweekly: "Biweekly",
  monthly: "Monthly",
  quarterly: "Quarterly",
  annually: "Annually",
};

function toNumber(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function DollarField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <span className="relative">
        <span className="text-muted-foreground pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm">
          $
        </span>
        <Input
          type="number"
          inputMode="decimal"
          step="0.01"
          min={0}
          className="pl-6"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </span>
    </label>
  );
}

function PercentField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <span className="relative">
        <Input
          type="number"
          inputMode="decimal"
          step="0.01"
          className="pr-7"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <span className="text-muted-foreground pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm">
          %
        </span>
      </span>
    </label>
  );
}

function FrequencyField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Frequency;
  onChange: (value: Frequency) => void;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as Frequency)}
        className="border-input bg-background h-9 w-full min-w-0 rounded-md border px-3 py-1 text-sm shadow-xs outline-none"
      >
        {FREQUENCY_OPTIONS.map((option) => (
          <option key={option} value={option}>
            {FREQUENCY_LABELS[option]}
          </option>
        ))}
      </select>
    </label>
  );
}

function FieldGroup({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`${card} flex flex-col gap-4 p-5`}>
      <h3 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
        {title}
      </h3>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{children}</div>
    </div>
  );
}

export function GrowthCalculator() {
  const [principal, setPrincipal] = useState("10000");
  const [contribution, setContribution] = useState("200");
  const [contributionFrequency, setContributionFrequency] =
    useState<Frequency>("monthly");
  const [timeHorizonYears, setTimeHorizonYears] = useState("30");
  const [compoundingFrequency, setCompoundingFrequency] =
    useState<Frequency>("monthly");
  const [rateOfReturnPercent, setRateOfReturnPercent] = useState("7");
  const [inflationRatePercent, setInflationRatePercent] = useState("3");
  const [expenseRatioPercent, setExpenseRatioPercent] = useState("0");

  const inputs: GrowthInputs = {
    principal: toNumber(principal),
    contribution: toNumber(contribution),
    contributionFrequency,
    timeHorizonYears: toNumber(timeHorizonYears),
    compoundingFrequency,
    rateOfReturnPercent: toNumber(rateOfReturnPercent),
    inflationRatePercent: toNumber(inflationRatePercent),
    expenseRatioPercent: toNumber(expenseRatioPercent),
  };

  const timeline = projectTimeline(inputs);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <FieldGroup title="Capital">
          <DollarField
            label="Starting balance"
            value={principal}
            onChange={setPrincipal}
          />
          <DollarField
            label="Recurring contribution"
            value={contribution}
            onChange={setContribution}
          />
          <FrequencyField
            label="Contribution frequency"
            value={contributionFrequency}
            onChange={setContributionFrequency}
          />
        </FieldGroup>

        <FieldGroup title="Time">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Time horizon (years)</span>
            <Input
              type="number"
              inputMode="decimal"
              step="1"
              min={0}
              value={timeHorizonYears}
              onChange={(e) => setTimeHorizonYears(e.target.value)}
            />
          </label>
          <FrequencyField
            label="Compounding frequency"
            value={compoundingFrequency}
            onChange={setCompoundingFrequency}
          />
        </FieldGroup>

        <FieldGroup title="Yield">
          <PercentField
            label="Rate of return (annual)"
            value={rateOfReturnPercent}
            onChange={setRateOfReturnPercent}
          />
          <PercentField
            label="Inflation rate (annual)"
            value={inflationRatePercent}
            onChange={setInflationRatePercent}
          />
        </FieldGroup>

        <FieldGroup title="Friction">
          <PercentField
            label="Fees / expense ratio (annual)"
            value={expenseRatioPercent}
            onChange={setExpenseRatioPercent}
          />
        </FieldGroup>
      </div>

      <div className={`${card} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className="p-3 font-medium">Years</th>
              <th className="p-3 font-medium">Principal + Contributed</th>
              <th className="p-3 font-medium">Nominal Future Value</th>
              <th className="p-3 font-medium">Real Future Value</th>
              <th className="p-3 font-medium">Interest Earned</th>
            </tr>
          </thead>
          <tbody>
            {timeline.map((row) => (
              <tr key={row.years} className="border-b last:border-0">
                <td className="p-3 font-medium tabular-nums">{row.years}</td>
                <td className="p-3 tabular-nums">
                  {formatDollars(row.principalPlusContributed)}
                </td>
                <td className="p-3 font-semibold tabular-nums text-green-600">
                  {formatDollars(row.nominalFutureValue)}
                </td>
                <td className="text-muted-foreground p-3 tabular-nums">
                  {formatDollars(row.realFutureValue)}
                </td>
                <td className="p-3 tabular-nums text-primary">
                  {formatDollars(row.interestEarned)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-muted-foreground text-xs">
        Real Future Value deflates the nominal result by the inflation rate
        to show today's purchasing power. This is a what-if planning
        calculator — nothing here reads from or writes to YNAB.
      </p>
    </div>
  );
}
