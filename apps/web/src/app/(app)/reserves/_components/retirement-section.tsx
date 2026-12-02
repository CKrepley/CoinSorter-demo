"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Button } from "@coinsorter/ui/button";

import { useTRPC } from "~/trpc/react";
import type { useCategoryCache } from "../../_components/category-cache";
import {
  formatMilliunits,
  goalPeriodAmounts,
} from "../../_components/goal-category-table";
import {
  calculateRetirement,
  balanceAfterYears,
  milestoneYears,
} from "../_lib/retirement-math";

type Category = NonNullable<
  ReturnType<typeof useCategoryCache>["categories"]["data"]
>["categoryGroups"][number]["categories"][number];

/** Editable calculator inputs (dollars / percents / ages). */
interface Values {
  currentAge: number;
  retirementAge: number;
  desiredAnnualIncome: number;
  otherAnnualIncome: number;
  expectedReturnPercent: number;
  inflationPercent: number;
  withdrawalRatePercent: number;
  /** null = use the Retirement category's own Monthly goal amount. */
  monthlyContribution: number | null;
}

const card = "rounded-xl border bg-card shadow-sm";
const usd = (dollars: number) => formatMilliunits(dollars * 1000);

function CompactStat({
  label,
  value,
  sub,
  colorClass,
}: {
  label: string;
  value: string;
  sub?: string;
  colorClass?: string;
}) {
  return (
    <div className="flex flex-col items-center gap-0.5 text-center">
      <span className="text-muted-foreground text-[10px] font-medium tracking-wide uppercase">
        {label}
      </span>
      <span className={`text-base font-semibold tabular-nums ${colorClass ?? ""}`}>
        {value}
      </span>
      {sub && <span className="text-muted-foreground text-[11px]">{sub}</span>}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  prefix,
  suffix,
  step = 1,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  prefix?: string;
  suffix?: string;
  step?: number;
  disabled?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-muted-foreground text-[11px] font-medium">{label}</span>
      <span className="relative">
        {prefix && (
          <span className="text-muted-foreground pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-sm">
            {prefix}
          </span>
        )}
        <input
          type="number"
          min={0}
          step={step}
          disabled={disabled}
          value={Number.isFinite(value) ? value : ""}
          onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))}
          className={`border-input bg-background focus:border-primary w-full rounded-md border py-1.5 text-sm shadow-sm focus:outline-none disabled:opacity-60 ${prefix ? "pl-6" : "pl-2.5"} ${suffix ? "pr-8" : "pr-2.5"}`}
        />
        {suffix && (
          <span className="text-muted-foreground pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-sm">
            {suffix}
          </span>
        )}
      </span>
    </label>
  );
}

function sameValues(a: Values, b: Values) {
  return (Object.keys(a) as (keyof Values)[]).every((k) => a[k] === b[k]);
}

/**
 * The Reserves page's Retirement area as ONE combined card: the YNAB goal
 * snapshot on top, then a calculator (editable assumptions on the left, "will
 * I reach my goal?" results on the right), then projected balances at each
 * milestone. Inputs persist in the `retirement_settings` row; the balance and
 * default contribution come live from the Retirement YNAB category.
 */
export function RetirementSection({ category }: { category: Category }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const settings = useQuery(trpc.reserves.retirement.get.queryOptions());

  const [values, setValues] = useState<Values | null>(null);
  // Load the saved row into the editable copy once; after that, local edits
  // are the source of truth until Save (same shape as the Mortgage form).
  useEffect(() => {
    if (values || !settings.data) return;
    const { id: _id, updatedAt: _updatedAt, ...saved } = settings.data;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setValues(saved);
  }, [settings.data, values]);

  const save = useMutation(
    trpc.reserves.retirement.update.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries(trpc.reserves.retirement.get.queryFilter()),
    }),
  );

  const goal = goalPeriodAmounts(category);
  const goalMonthlyDollars = goal ? goal.monthly / 1000 : 0;
  const balanceDollars = category.balance / 1000;
  const percentComplete = category.goalTarget
    ? category.balance / category.goalTarget
    : null;

  const saved: Values | null = settings.data
    ? (({ id: _id, updatedAt: _u, ...rest }) => rest)(settings.data)
    : null;
  const unsaved = values != null && saved != null && !sameValues(values, saved);

  const set = (patch: Partial<Values>) =>
    setValues((prev) => (prev ? { ...prev, ...patch } : prev));

  const usingGoal = values?.monthlyContribution == null;
  const contribution = values
    ? (values.monthlyContribution ?? goalMonthlyDollars)
    : 0;

  const result = values
    ? calculateRetirement({
        balance: balanceDollars,
        currentAge: values.currentAge,
        retirementAge: values.retirementAge,
        monthlyContribution: contribution,
        expectedReturnPercent: values.expectedReturnPercent,
        inflationPercent: values.inflationPercent,
        desiredAnnualIncome: values.desiredAnnualIncome,
        otherAnnualIncome: values.otherAnnualIncome,
        withdrawalRatePercent: values.withdrawalRatePercent,
      })
    : null;

  return (
    <div className={card}>
      {/* --- YNAB goal snapshot (unchanged stats) ------------------------- */}
      <div className="grid grid-cols-3 gap-3 p-4 sm:grid-cols-6">
        <CompactStat
          label="Balance"
          value={formatMilliunits(category.balance)}
          colorClass={category.balance < 0 ? "text-destructive" : "text-green-600"}
        />
        <CompactStat
          label="Target"
          value={category.goalTarget ? formatMilliunits(category.goalTarget) : "—"}
          colorClass="text-blue-600"
        />
        <CompactStat
          label="% Complete"
          value={percentComplete != null ? `${Math.round(percentComplete * 100)}%` : "—"}
          colorClass={
            percentComplete == null
              ? "text-blue-600"
              : percentComplete >= 1
                ? "text-green-600"
                : "text-destructive"
          }
        />
        <CompactStat
          label="Weekly"
          value={goal ? formatMilliunits(goal.weekly) : "—"}
          colorClass="text-primary"
        />
        <CompactStat
          label="Monthly"
          value={goal ? formatMilliunits(goal.monthly) : "—"}
          colorClass="text-primary"
        />
        <CompactStat
          label="Yearly"
          value={goal ? formatMilliunits(goal.yearly) : "—"}
          colorClass="text-primary"
        />
      </div>

      {settings.isError ? (
        <div className="text-muted-foreground border-t p-4 text-sm">
          The calculator's saved settings couldn't be loaded — if the
          <code className="mx-1">retirement_settings</code>
          table hasn't been created on this database yet, run the schema push.
        </div>
      ) : !values ? (
        <div className="text-muted-foreground border-t p-4 text-sm">
          Loading calculator…
        </div>
      ) : (
        <>
          {/* --- Calculator: assumptions | results -------------------------- */}
          <div className="grid gap-6 border-t p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <div className="flex flex-col gap-3">
              <h3 className="text-sm font-semibold">Assumptions</h3>
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label="Current age"
                  value={values.currentAge}
                  onChange={(n) => set({ currentAge: n })}
                />
                <Field
                  label="Retire at age"
                  value={values.retirementAge}
                  onChange={(n) => set({ retirementAge: n })}
                />
                <Field
                  label="Income wanted / yr (today's $)"
                  value={values.desiredAnnualIncome}
                  onChange={(n) => set({ desiredAnnualIncome: n })}
                  prefix="$"
                  step={1000}
                />
                <Field
                  label="Other income / yr (today's $)"
                  value={values.otherAnnualIncome}
                  onChange={(n) => set({ otherAnnualIncome: n })}
                  prefix="$"
                  step={1000}
                />
                <Field
                  label="Expected return"
                  value={values.expectedReturnPercent}
                  onChange={(n) => set({ expectedReturnPercent: n })}
                  suffix="%"
                  step={0.1}
                />
                <Field
                  label="Inflation"
                  value={values.inflationPercent}
                  onChange={(n) => set({ inflationPercent: n })}
                  suffix="%"
                  step={0.1}
                />
                <Field
                  label="Withdrawal rate"
                  value={values.withdrawalRatePercent}
                  onChange={(n) => set({ withdrawalRatePercent: n })}
                  suffix="%"
                  step={0.1}
                />
                <Field
                  label="Monthly contribution"
                  value={usingGoal ? goalMonthlyDollars : (values.monthlyContribution ?? 0)}
                  onChange={(n) => set({ monthlyContribution: n })}
                  prefix="$"
                  step={50}
                  disabled={usingGoal}
                />
              </div>
              <label className="text-muted-foreground flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={usingGoal}
                  onChange={(e) =>
                    set({
                      monthlyContribution: e.target.checked ? null : goalMonthlyDollars,
                    })
                  }
                />
                Use the Retirement goal's monthly amount ({usd(goalMonthlyDollars)})
              </label>
              <div className="flex items-center gap-3">
                <Button
                  size="sm"
                  disabled={!unsaved || save.isPending}
                  onClick={() => save.mutate(values)}
                >
                  {save.isPending ? "Saving…" : "Save"}
                </Button>
                {unsaved ? (
                  <span className="text-xs text-amber-600">Unsaved changes</span>
                ) : save.isError ? (
                  <span className="text-destructive text-xs">Save failed — try again</span>
                ) : (
                  <span className="text-muted-foreground text-xs">Saved</span>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <h3 className="text-sm font-semibold">Will you reach your goal?</h3>
              {!result?.valid ? (
                <p className="text-muted-foreground text-sm">
                  {result?.reason ?? ""}
                </p>
              ) : (
                <>
                  <div
                    className={`rounded-lg border p-3 ${result.onTrack ? "border-green-600/40 bg-green-600/10" : "border-destructive/40 bg-destructive/10"}`}
                  >
                    <div
                      className={`text-sm font-semibold ${result.onTrack ? "text-green-600" : "text-destructive"}`}
                    >
                      {result.onTrack
                        ? `On track — ${usd(result.gap)} ahead of target`
                        : `Short by ${usd(-result.gap)} at age ${values.retirementAge}`}
                    </div>
                    <div className="text-muted-foreground mt-0.5 text-xs">
                      Projected {usd(result.projectedBalance)} vs {usd(result.nestEggNeeded)}{" "}
                      needed
                      {result.fundedRatio != null &&
                        ` (${Math.round(result.fundedRatio * 100)}% funded)`}
                      .
                      {!result.onTrack && result.requiredMonthly != null && (
                        <>
                          {" "}
                          Contributing{" "}
                          <span className="text-foreground font-semibold">
                            {usd(result.requiredMonthly)}/mo
                          </span>{" "}
                          (+{usd(result.extraMonthlyNeeded)}) would close it.
                        </>
                      )}
                    </div>
                  </div>
                  <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
                    <dt className="text-muted-foreground">Years until retirement</dt>
                    <dd className="text-right font-medium tabular-nums">
                      {result.yearsToRetire}
                    </dd>
                    <dt className="text-muted-foreground">
                      Projected balance at {values.retirementAge}
                    </dt>
                    <dd className="text-right font-medium tabular-nums">
                      {usd(result.projectedBalance)}
                      <span className="text-muted-foreground block text-[11px] font-normal">
                        {usd(result.projectedBalanceToday)} in today's dollars
                      </span>
                    </dd>
                    <dt className="text-muted-foreground">Nest egg needed</dt>
                    <dd className="text-right font-medium tabular-nums">
                      {usd(result.nestEggNeeded)}
                      <span className="text-muted-foreground block text-[11px] font-normal">
                        {usd(result.nestEggNeededToday)} in today's dollars
                      </span>
                    </dd>
                    <dt className="text-muted-foreground">Yearly income it supports</dt>
                    <dd className="text-right font-medium tabular-nums">
                      {usd(result.sustainableIncomeToday)}
                      <span className="text-muted-foreground block text-[11px] font-normal">
                        today's dollars, incl. other income · wanted{" "}
                        {usd(values.desiredAnnualIncome)}
                      </span>
                    </dd>
                    <dt className="text-muted-foreground">Contribution used</dt>
                    <dd className="text-right font-medium tabular-nums">
                      {usd(contribution)}/mo
                      <span className="text-muted-foreground block text-[11px] font-normal">
                        {usingGoal ? "Retirement goal amount" : "custom amount"}
                      </span>
                    </dd>
                  </dl>
                </>
              )}
            </div>
          </div>

          {/* --- Milestone projections (same assumptions) -------------------- */}
          {result?.valid && (
            <div className="flex flex-col gap-3 border-t p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h3 className="text-sm font-semibold">Projected balance</h3>
                <span className="text-muted-foreground text-xs">
                  {usd(contribution)}/mo at {values.expectedReturnPercent}% a year, nominal
                  dollars
                </span>
              </div>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                {milestoneYears(result.yearsToRetire).map((years) => (
                  <CompactStat
                    key={years}
                    label={years === 1 ? "1 year" : `${years} years`}
                    value={usd(
                      balanceAfterYears(
                        balanceDollars,
                        contribution,
                        values.expectedReturnPercent,
                        years,
                      ),
                    )}
                    sub={`age ${Math.round(values.currentAge + years)}`}
                    colorClass="text-green-600"
                  />
                ))}
                <CompactStat
                  label="At retirement"
                  value={usd(result.projectedBalance)}
                  sub={`age ${values.retirementAge}`}
                  colorClass={result.onTrack ? "text-green-600" : "text-destructive"}
                />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
