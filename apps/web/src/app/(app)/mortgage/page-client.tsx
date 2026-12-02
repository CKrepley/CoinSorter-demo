"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Button } from "@coinsorter/ui/button";
import { Skeleton } from "@coinsorter/ui/skeleton";

import type { MortgageFormState } from "./_components/mortgage-form";
import { useTRPC } from "~/trpc/react";
import { MonthlyPaymentBreakdown } from "./_components/monthly-payment-breakdown";
import {
  EscrowSection,
  LoanSection,
  PmiSection,
  PurchaseSection,
  SpeculateSection,
} from "./_components/mortgage-form";
import { PayoffChart } from "./_components/payoff-chart";
import { PayoffSummary } from "./_components/payoff-summary";
import {
  computeMonthlyPayment,
  simulateAmortization,
} from "./_lib/amortization";
import { DEFAULT_MORTGAGE_VALUES } from "./_lib/defaults";

export default function MortgagePage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const settings = useQuery(trpc.mortgage.settings.get.queryOptions());
  const homeValueLookup = useQuery(trpc.mortgage.homeValueLookup.queryOptions());

  const [values, setValues] = useState<MortgageFormState>(
    DEFAULT_MORTGAGE_VALUES,
  );
  // Loads the persisted row into the editable form exactly once, when it
  // first arrives — after that, local edits are the source of truth until
  // the user hits Save (same "editable local copy, explicit save" shape as
  // `RuleTemplateForm`).
  const [loadedFromServer, setLoadedFromServer] = useState(false);
  useEffect(() => {
    if (loadedFromServer || !settings.data) return;
    const { id: _id, updatedAt: _updatedAt, ...saved } = settings.data;
    setValues(saved);
    setLoadedFromServer(true);
  }, [settings.data, loadedFromServer]);

  const saveSettings = useMutation(
    trpc.mortgage.settings.update.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries(trpc.mortgage.settings.get.queryFilter()),
    }),
  );

  const patch = (p: Partial<MortgageFormState>) =>
    setValues((prev) => ({ ...prev, ...p }));

  const originalLoanAmount = Math.max(0, values.originalLoanAmount);

  // Where the Home value number comes from: nothing fills it in — it's typed
  // by hand and saved with the rest of the form. `updatedAt` is null until the
  // settings row has been saved at least once, i.e. the value is still the
  // starting placeholder. (It's the row's last-save time, not specifically the
  // Home value field's.)
  const savedHomeValue = settings.data?.homeValue;
  const homeValueUnsaved =
    savedHomeValue != null && values.homeValue !== savedHomeValue;
  const lastSaved = settings.data?.updatedAt
    ? new Date(settings.data.updatedAt).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : null;
  const lookupUrl = homeValueLookup.data?.url ?? null;
  const homeValueNote = (
    <div className="flex flex-col gap-0.5 pl-6 text-xs">
      <span
        className={
          homeValueUnsaved ? "text-amber-600" : "text-muted-foreground"
        }
      >
        {homeValueUnsaved
          ? "Unsaved change — press Save to keep it."
          : lastSaved
            ? `Entered by hand · settings last saved ${lastSaved}. Not auto-updated.`
            : "Starting placeholder — not looked up from anywhere yet. Enter your current value."}
      </span>
      {lookupUrl && (
        <a
          href={lookupUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary w-fit hover:underline"
        >
          Look up current value ↗
        </a>
      )}
    </div>
  );

  const { baseline, scenario } = useMemo(() => {
    const shared = {
      currentBalance: values.currentBalance,
      originalLoanAmount,
      annualRatePercent: values.annualRatePercent,
      remainingYears: values.remainingYears,
      monthlyPmi: values.monthlyPmi,
      pmiRemovalLtvPercent: values.pmiRemovalEnabled
        ? values.pmiRemovalLtvPercent
        : null,
    };
    return {
      baseline: simulateAmortization({ ...shared, extraMonthlyPayment: 0 }),
      scenario: simulateAmortization({
        ...shared,
        extraMonthlyPayment: values.extraMonthlyPayment,
      }),
    };
  }, [values, originalLoanAmount]);

  const scheduledPayment = computeMonthlyPayment(
    values.currentBalance,
    values.annualRatePercent / 100 / 12,
    Math.max(1, Math.round(values.remainingYears * 12)),
  );
  const currentLtvPercent =
    originalLoanAmount > 0
      ? (values.currentBalance / originalLoanAmount) * 100
      : 0;
  const pmiActiveToday =
    values.monthlyPmi > 0 &&
    (!values.pmiRemovalEnabled ||
      currentLtvPercent > values.pmiRemovalLtvPercent);

  const sectionDivider = "min-w-0 border-l pl-6 first:border-l-0 first:pl-0";

  if (settings.isLoading) {
    return (
      <main className="container mx-auto flex max-w-[1500px] flex-col gap-4 px-4 py-6">
        <div className="bg-card grid grid-cols-5 gap-x-6 gap-y-4 rounded-xl border p-4 shadow-sm">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-40 w-full" />
          ))}
        </div>
        <Skeleton className="h-8 w-24" />
        <div className="grid gap-4 lg:grid-cols-[3fr_1fr]">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      </main>
    );
  }

  return (
    <main className="animate-in fade-in-0 container mx-auto flex max-w-[1500px] flex-col gap-4 px-4 py-6 duration-300">
      <div className="bg-card grid grid-cols-5 gap-x-6 gap-y-4 rounded-xl border p-4 shadow-sm">
        <div className={sectionDivider}>
          <PurchaseSection
            values={values}
            onChange={patch}
            homeValueNote={homeValueNote}
          />
        </div>
        <div className={sectionDivider}>
          <LoanSection values={values} onChange={patch} />
        </div>
        <div className={sectionDivider}>
          <PmiSection values={values} onChange={patch} />
        </div>
        <div className={sectionDivider}>
          <EscrowSection values={values} onChange={patch} />
        </div>
        <div className={sectionDivider}>
          <SpeculateSection values={values} onChange={patch} />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <Button
          size="sm"
          onClick={() => saveSettings.mutate(values)}
          disabled={saveSettings.isPending}
        >
          {saveSettings.isPending ? "Saving…" : "Save"}
        </Button>
        {saveSettings.isSuccess && (
          <span className="text-muted-foreground text-sm">Saved.</span>
        )}
        {saveSettings.error && (
          <span className="text-destructive text-sm">
            {saveSettings.error.message}
          </span>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[3fr_1fr]">
        <div className="bg-card rounded-xl border p-4 shadow-sm">
          <PayoffChart baseline={baseline} scenario={scenario} />
        </div>

        <div className="bg-card flex flex-col gap-4 rounded-xl border p-4 shadow-sm">
          <PayoffSummary baseline={baseline} scenario={scenario} />
          <div className="border-t pt-4">
            <MonthlyPaymentBreakdown
              values={values}
              scheduledPayment={scheduledPayment}
              pmiActiveToday={pmiActiveToday}
            />
          </div>
        </div>
      </div>
    </main>
  );
}
