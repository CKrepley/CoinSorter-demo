"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { RouterOutputs } from "@coinsorter/api";
import { Button } from "@coinsorter/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@coinsorter/ui/dialog";
import { Skeleton } from "@coinsorter/ui/skeleton";

import { useTRPC } from "~/trpc/react";
import { computeMonthlyPayment } from "../_lib/amortization";
import { formatUsdPrecise } from "../_lib/format";
import type { DebtFormValues } from "./debt-form";
import { DEBT_TYPE_LABELS, DebtForm } from "./debt-form";

type Debt = RouterOutputs["debt"]["list"][number];

function emptyFormValues(): DebtFormValues {
  return {
    name: "",
    debtType: "credit_card",
    manualBalance: 0,
    annualRatePercent: 0,
    minimumPayment: 0,
    originalAmount: 0,
    openedDate: "",
    dueDay: "",
    notes: "",
  };
}

function formValuesFrom(debt: Debt): DebtFormValues {
  return {
    name: debt.name,
    debtType: debt.debtType,
    manualBalance: debt.manualBalance,
    annualRatePercent: debt.annualRatePercent,
    minimumPayment: debt.minimumPayment,
    originalAmount: debt.originalAmount,
    openedDate: debt.openedDate ?? "",
    dueDay: debt.dueDay ?? "",
    notes: debt.notes ?? "",
  };
}

/** "Add Debt" — a first source-picker step (manual / an existing YNAB
 * account / the Mortgage settings row) that seeds the manual-entry form's
 * starting values, then the same `DebtForm` used for inline editing. Only
 * the balance is ever actually live-linked once created (see the
 * schema-file comment on `DEBT_SOURCES`) — every other field seeded here is
 * just a starting point, fully editable before or after submit. */
function AddDebtDialog() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"source" | "form">("source");
  const [initialValues, setInitialValues] = useState<DebtFormValues>(emptyFormValues());
  const [source, setSource] = useState<"manual" | "ynab_account" | "mortgage">("manual");
  const [ynabAccountId, setYnabAccountId] = useState<string | null>(null);

  const importSources = useQuery(trpc.debt.importSources.list.queryOptions());
  const mortgageSettings = useQuery(trpc.mortgage.settings.get.queryOptions());

  const reset = () => {
    setStep("source");
    setInitialValues(emptyFormValues());
    setSource("manual");
    setYnabAccountId(null);
  };

  const createDebt = useMutation(
    trpc.debt.create.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries(trpc.debt.list.queryFilter());
        setOpen(false);
        reset();
      },
    }),
  );

  function chooseManual() {
    setSource("manual");
    setYnabAccountId(null);
    setInitialValues(emptyFormValues());
    setStep("form");
  }

  function chooseYnabAccount(account: { id: string; name: string; balance: number }) {
    setSource("ynab_account");
    setYnabAccountId(account.id);
    setInitialValues({
      ...emptyFormValues(),
      name: account.name,
      debtType: "credit_card",
      // YNAB shows a liability account's balance as negative when money is
      // owed (see the matching comment in `resolveLiveBalance` server-side)
      // — negate so this starting figure reads as a plain positive amount
      // owed, same as every other debt field.
      manualBalance: -account.balance / 1000,
    });
    setStep("form");
  }

  function chooseMortgage() {
    if (!mortgageSettings.data) return;
    const settings = mortgageSettings.data;
    const monthlyRate = settings.annualRatePercent / 100 / 12;
    const scheduledMonths = Math.max(1, Math.round(settings.remainingYears * 12));
    setSource("mortgage");
    setYnabAccountId(null);
    setInitialValues({
      ...emptyFormValues(),
      name: "Mortgage",
      debtType: "mortgage",
      manualBalance: settings.currentBalance,
      annualRatePercent: settings.annualRatePercent,
      minimumPayment: Math.round(computeMonthlyPayment(settings.currentBalance, monthlyRate, scheduledMonths)),
      originalAmount: settings.originalLoanAmount,
    });
    setStep("form");
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button>Add Debt</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{step === "source" ? "Add a debt" : "Debt details"}</DialogTitle>
        </DialogHeader>

        {step === "source" && (
          <div className="flex flex-col gap-3">
            <Button variant="outline" onClick={chooseManual}>
              Enter manually
            </Button>

            <div className="flex flex-col gap-1">
              <p className="text-muted-foreground text-xs tracking-wide uppercase">
                Import from a YNAB account
              </p>
              {importSources.isLoading && <Skeleton className="h-8 w-full" />}
              {importSources.data?.ynabAccounts.length === 0 && (
                <p className="text-muted-foreground text-sm">
                  No open credit card/loan-type YNAB accounts cached.
                </p>
              )}
              {importSources.data?.ynabAccounts.map((account) => (
                <Button
                  key={account.id}
                  variant="outline"
                  className="justify-between"
                  onClick={() => chooseYnabAccount(account)}
                >
                  <span>{account.name}</span>
                  <span className="text-muted-foreground text-xs">
                    {formatUsdPrecise(-account.balance / 1000)}
                  </span>
                </Button>
              ))}
            </div>

            {importSources.data?.mortgageAvailable && (
              <div className="flex flex-col gap-1">
                <p className="text-muted-foreground text-xs tracking-wide uppercase">
                  Import from Mortgage
                </p>
                <Button variant="outline" onClick={chooseMortgage} disabled={!mortgageSettings.data}>
                  Mortgage
                  {mortgageSettings.data && (
                    <span className="text-muted-foreground ml-auto text-xs">
                      {formatUsdPrecise(mortgageSettings.data.currentBalance)}
                    </span>
                  )}
                </Button>
              </div>
            )}
          </div>
        )}

        {step === "form" && (
          <DebtForm
            initial={initialValues}
            submitLabel="Add Debt"
            isPending={createDebt.isPending}
            isBalanceEditable={source === "manual"}
            liveBalanceNote={
              source === "manual" ? undefined : `🔗 Linked — ${formatUsdPrecise(initialValues.manualBalance)} (auto-updates)`
            }
            onCancel={() => setStep("source")}
            onSubmit={(values) =>
              createDebt.mutate({
                name: values.name,
                debtType: values.debtType,
                source,
                ynabAccountId,
                manualBalance: values.manualBalance,
                annualRatePercent: values.annualRatePercent,
                minimumPayment: values.minimumPayment,
                originalAmount: values.originalAmount,
                openedDate: values.openedDate || null,
                dueDay: values.dueDay === "" ? null : values.dueDay,
                notes: values.notes || null,
              })
            }
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function balanceBadge(debt: Debt): { text: string; className: string } {
  if (debt.balanceSource === "manual") return { text: "Manual", className: "text-muted-foreground" };
  if (debt.balanceSource === "live") return { text: "🔗 Linked", className: "text-primary" };
  return { text: "⚠ Linked source not found — showing manual fallback", className: "text-destructive" };
}

function DebtRow({
  debt,
  isFocused,
  onFocus,
}: {
  debt: Debt;
  isFocused: boolean;
  onFocus: () => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const invalidate = () => queryClient.invalidateQueries(trpc.debt.list.queryFilter());

  const updateDebt = useMutation(
    trpc.debt.update.mutationOptions({
      onSuccess: () => {
        void invalidate();
        setIsEditing(false);
      },
      onError: (err) => setError(err.message),
    }),
  );
  const deleteDebt = useMutation(
    trpc.debt.delete.mutationOptions({
      onSuccess: invalidate,
      onError: (err) => setError(err.message),
    }),
  );
  const convertToManual = useMutation(
    trpc.debt.update.mutationOptions({
      onSuccess: invalidate,
      onError: (err) => setError(err.message),
    }),
  );

  const badge = balanceBadge(debt);

  return (
    <li className={`bg-muted flex flex-col gap-3 rounded-md p-3 ${isFocused ? "ring-primary ring-2" : ""}`}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          {isEditing ? (
            <DebtForm
              initial={formValuesFrom(debt)}
              submitLabel="Save"
              isPending={updateDebt.isPending}
              layout="horizontal"
              isBalanceEditable={debt.source === "manual"}
              liveBalanceNote={
                debt.source === "manual" ? undefined : `🔗 Linked — ${formatUsdPrecise(debt.effectiveBalance)} (auto-updates)`
              }
              onCancel={() => setIsEditing(false)}
              onSubmit={(values) =>
                updateDebt.mutate({
                  id: debt.id,
                  name: values.name,
                  debtType: values.debtType,
                  manualBalance: values.manualBalance,
                  annualRatePercent: values.annualRatePercent,
                  minimumPayment: values.minimumPayment,
                  originalAmount: values.originalAmount,
                  openedDate: values.openedDate || null,
                  dueDay: values.dueDay === "" ? null : values.dueDay,
                  notes: values.notes || null,
                })
              }
            />
          ) : (
            <>
              <p className="text-[1.0625rem] font-medium">
                {debt.name}{" "}
                <span className="text-muted-foreground text-sm font-normal">
                  ({DEBT_TYPE_LABELS[debt.debtType]})
                </span>
              </p>
              <p className="text-muted-foreground text-sm">
                {formatUsdPrecise(debt.effectiveBalance)} balance · {debt.annualRatePercent}% APR ·{" "}
                {formatUsdPrecise(debt.minimumPayment)}/mo minimum
                {debt.dueDay ? ` · due day ${debt.dueDay}` : ""}
              </p>
              <p className={`text-xs ${badge.className}`}>{badge.text}</p>
            </>
          )}
        </div>
        {!isEditing && (
          <div className="flex shrink-0 items-center gap-2">
            <Button size="sm" variant={isFocused ? "default" : "outline"} onClick={onFocus}>
              {isFocused ? "Focused" : "Focus"}
            </Button>
            {debt.balanceSource === "manual-fallback" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  convertToManual.mutate({
                    id: debt.id,
                    source: "manual",
                    ynabAccountId: null,
                    manualBalance: debt.effectiveBalance,
                  })
                }
              >
                Convert to manual
              </Button>
            )}
            <Button size="sm" onClick={() => setIsEditing(true)}>
              Edit
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                setError(null);
                if (confirm(`Delete "${debt.name}"? This cannot be undone.`)) {
                  deleteDebt.mutate({ id: debt.id });
                }
              }}
              disabled={deleteDebt.isPending}
            >
              Delete
            </Button>
          </div>
        )}
      </div>
      {error && <p className="text-destructive text-sm">{error}</p>}
    </li>
  );
}

export function DebtList({
  focusedDebtId,
  onFocus,
}: {
  focusedDebtId: string | null;
  onFocus: (id: string) => void;
}) {
  const trpc = useTRPC();
  const debts = useQuery(trpc.debt.list.queryOptions());

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">Debts</h2>
        <AddDebtDialog />
      </div>

      {debts.isLoading && (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      )}
      {!debts.isLoading && debts.data?.length === 0 && (
        <p className="text-muted-foreground text-sm">No debts yet.</p>
      )}
      {debts.data && debts.data.length > 0 && (
        <ul className="animate-in fade-in-0 flex flex-col gap-2 duration-300">
          {debts.data.map((debt) => (
            <DebtRow
              key={debt.id}
              debt={debt}
              isFocused={debt.id === focusedDebtId}
              onFocus={() => onFocus(debt.id)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
