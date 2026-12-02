"use client";

import { useState } from "react";

import type { DEBT_TYPES } from "@coinsorter/db/schema";
import { Button } from "@coinsorter/ui/button";
import { Input } from "@coinsorter/ui/input";
import { Label } from "@coinsorter/ui/label";

export type DebtType = (typeof DEBT_TYPES)[number];

export const DEBT_TYPE_LABELS: Record<DebtType, string> = {
  credit_card: "Credit card",
  mortgage: "Mortgage",
  store_finance: "Store finance plan",
  personal_loan: "Personal loan",
  other: "Other",
};

export interface DebtFormValues {
  name: string;
  debtType: DebtType;
  manualBalance: number;
  annualRatePercent: number;
  minimumPayment: number;
  originalAmount: number;
  openedDate: string;
  dueDay: number | "";
  notes: string;
}

/** Shared by "add a new debt" (the modal's manual-entry step, `layout:
 * "vertical"`) and "edit an existing debt" (inline in the row, `layout:
 * "horizontal"`) — same fields either way, same trick as `RuleForm` in
 * `distribution/page.tsx`. The balance field itself is only editable here
 * when the debt is manual — a linked debt's balance is read-only context
 * (`liveBalanceNote`), since only "convert to manual" (on the row) changes
 * how a linked debt's balance is sourced. */
export function DebtForm({
  initial,
  submitLabel,
  isPending,
  layout = "vertical",
  isBalanceEditable,
  liveBalanceNote,
  onSubmit,
  onCancel,
}: {
  initial: DebtFormValues;
  submitLabel: string;
  isPending: boolean;
  layout?: "vertical" | "horizontal";
  isBalanceEditable: boolean;
  liveBalanceNote?: string;
  onSubmit: (values: DebtFormValues) => void;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [debtType, setDebtType] = useState<DebtType>(initial.debtType);
  const [manualBalance, setManualBalance] = useState(initial.manualBalance);
  const [annualRatePercent, setAnnualRatePercent] = useState(initial.annualRatePercent);
  const [minimumPayment, setMinimumPayment] = useState(initial.minimumPayment);
  const [originalAmount, setOriginalAmount] = useState(initial.originalAmount);
  const [openedDate, setOpenedDate] = useState(initial.openedDate);
  const [dueDay, setDueDay] = useState<number | "">(initial.dueDay);
  const [notes, setNotes] = useState(initial.notes);

  const fieldClassName = layout === "horizontal" ? "flex min-w-40 flex-col gap-1" : "flex flex-col gap-1";
  const inputClassName = layout === "horizontal" ? "bg-background dark:bg-black border-border" : undefined;

  return (
    <form
      className={layout === "horizontal" ? "flex flex-col gap-3" : "flex flex-col gap-2"}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({
          name,
          debtType,
          manualBalance,
          annualRatePercent,
          minimumPayment,
          originalAmount,
          openedDate,
          dueDay,
          notes,
        });
      }}
    >
      <div
        className={
          layout === "horizontal"
            ? "flex flex-wrap items-start gap-3"
            : "flex flex-col gap-2"
        }
      >
        <div className={fieldClassName}>
          <Label>Name</Label>
          <Input
            className={inputClassName}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Chase Freedom"
            required
          />
        </div>
        <div className={fieldClassName}>
          <Label>Type</Label>
          <select
            className={`rounded-md border px-2 py-1 text-sm ${
              layout === "horizontal" ? "bg-background border-border dark:bg-black" : "border-input bg-transparent"
            }`}
            value={debtType}
            onChange={(e) => setDebtType(e.target.value as DebtType)}
          >
            {Object.entries(DEBT_TYPE_LABELS).map(([value, typeLabel]) => (
              <option key={value} value={value}>
                {typeLabel}
              </option>
            ))}
          </select>
        </div>
        <div className={fieldClassName}>
          <Label>Balance</Label>
          {isBalanceEditable ? (
            <Input
              className={inputClassName}
              type="number"
              value={manualBalance}
              onChange={(e) => setManualBalance(Number(e.target.value))}
              min={0}
              step={0.01}
            />
          ) : (
            <p className="text-muted-foreground pt-1.5 text-sm">{liveBalanceNote}</p>
          )}
        </div>
        <div className={fieldClassName}>
          <Label>Interest rate (APR)</Label>
          <Input
            className={inputClassName}
            type="number"
            value={annualRatePercent}
            onChange={(e) => setAnnualRatePercent(Number(e.target.value))}
            min={0}
            step={0.05}
          />
        </div>
        <div className={fieldClassName}>
          <Label>Minimum payment</Label>
          <Input
            className={inputClassName}
            type="number"
            value={minimumPayment}
            onChange={(e) => setMinimumPayment(Number(e.target.value))}
            min={0}
            step={1}
          />
        </div>
        <div className={fieldClassName}>
          <Label>Original amount</Label>
          <Input
            className={inputClassName}
            type="number"
            value={originalAmount}
            onChange={(e) => setOriginalAmount(Number(e.target.value))}
            min={0}
            step={1}
          />
        </div>
        <div className={fieldClassName}>
          <Label>Opened</Label>
          <Input
            className={inputClassName}
            type="date"
            value={openedDate}
            onChange={(e) => setOpenedDate(e.target.value)}
          />
        </div>
        <div className={fieldClassName}>
          <Label>Due day</Label>
          <Input
            className={inputClassName}
            type="number"
            value={dueDay}
            onChange={(e) => setDueDay(e.target.value === "" ? "" : Number(e.target.value))}
            min={1}
            max={31}
            placeholder="1-31"
          />
        </div>
        {layout !== "horizontal" && (
          <div className={fieldClassName}>
            <Label>Notes</Label>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        )}
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={isPending}>
          {isPending ? "Saving…" : submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
