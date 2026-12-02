"use client";

import { useState } from "react";

import type { DatePattern } from "@coinsorter/db/schema";
import { Button } from "@coinsorter/ui/button";
import { Input } from "@coinsorter/ui/input";
import { Label } from "@coinsorter/ui/label";

export type LookbackUnit = "days" | "weeks" | "months";

export interface RuleFormValues {
  name: string;
  payeeName: string;
  memoPattern: string;
  days: string;
  toleranceDays: number;
  lookbackAmount: number;
  lookbackUnit: LookbackUnit;
}

export function ruleFormValuesFrom(
  name: string,
  payeeName: string,
  memoPattern: string,
  datePattern: DatePattern,
  lookbackAmount: number,
  lookbackUnit: LookbackUnit,
): RuleFormValues {
  return {
    name,
    payeeName,
    memoPattern,
    days: datePattern.days.join(", "),
    toleranceDays: datePattern.toleranceDays,
    lookbackAmount,
    lookbackUnit,
  };
}

/** Human-readable summary of a rule's memo condition, for the collapsed row. */
export function describeMemoPattern(memoPattern: string): string {
  const trimmed = memoPattern.trim();
  if (trimmed === "") return "blank";
  if (trimmed === "*") return "not blank";
  return `matches "${trimmed}"`;
}

/** Resolves a rule's day-of-month pattern into the concrete ranges it accepts
 * (e.g. days 15, 30 ± 3 → "12–18, 27–31"), mirroring `matchesDatePattern` in
 * the paycheck check: a deposit matches if its day-of-month is within
 * `toleranceDays` of any listed day. Ranges are clamped to 1–31 and overlapping
 * ones merged. */
export function describeDatePattern(pattern: DatePattern): string {
  const ranges = pattern.days
    .map((d) => [Math.max(1, d - pattern.toleranceDays), Math.min(31, d + pattern.toleranceDays)] as const)
    .sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [start, end] of ranges) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1] + 1) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged
    .map(([s, e]) => (s === e ? ordinal(s) : `${ordinal(s)}–${ordinal(e)}`))
    .join(", ");
}

/** 1 → "1st", 12 → "12th", 23 → "23rd". */
export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  const suffix = { 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th";
  return `${n}${suffix}`;
}

/** "10 days", "1 week" — singular when the amount is 1. */
export function describeLookback(amount: number, unit: LookbackUnit): string {
  return `${amount} ${amount === 1 ? unit.slice(0, -1) : unit}`;
}

/** The date window a check run today would search, mirroring the since/until
 * dates in `runPaycheckCheck` (look-back converted to days, months = 30). */
export function describeLookbackWindow(amount: number, unit: LookbackUnit): string {
  const days = amount * (unit === "days" ? 1 : unit === "weeks" ? 7 : 30);
  const fmt = (d: Date) =>
    d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const today = new Date();
  const since = new Date(today.getTime() - days * 24 * 60 * 60 * 1000);
  return `${fmt(since)} – ${fmt(today)}`;
}

/** Shared by "add a new rule" and "edit an existing rule" — same fields either way.
 * `layout: "horizontal"` (used for the inline edit-in-place row) lays the
 * fields out side by side instead of stacked, so editing doesn't blow out
 * the rule row's height; `"vertical"` (the modal's Add Rule form) keeps the
 * original stacked layout, which reads better in a narrower dialog. */
export function RuleForm(props: {
  initial: RuleFormValues;
  submitLabel: string;
  isPending: boolean;
  layout?: "vertical" | "horizontal";
  onSubmit: (values: {
    name: string;
    payeeName: string;
    memoPattern: string;
    datePattern: DatePattern;
    lookbackAmount: number;
    lookbackUnit: LookbackUnit;
  }) => void;
  onCancel?: () => void;
  /** Extra content shown at the far right of the Save/Cancel row (horizontal
   * layout only) — the rule's Enabled/Disabled toggle, so it lines up with
   * the buttons instead of towering over the whole form via the outer row's
   * `items-center`. */
  trailingContent?: React.ReactNode;
}) {
  const layout = props.layout ?? "vertical";
  const [name, setName] = useState(props.initial.name);
  const [payeeName, setPayeeName] = useState(props.initial.payeeName);
  const [memoPattern, setMemoPattern] = useState(props.initial.memoPattern);
  const [days, setDays] = useState(props.initial.days);
  const [tolerance, setTolerance] = useState(props.initial.toleranceDays);
  const [lookbackAmount, setLookbackAmount] = useState(
    props.initial.lookbackAmount,
  );
  const [lookbackUnit, setLookbackUnit] = useState<LookbackUnit>(
    props.initial.lookbackUnit,
  );

  const fieldClassName =
    layout === "horizontal"
      ? "flex min-w-40 flex-col gap-1"
      : "flex flex-col gap-1";
  // The horizontal (inline edit-in-place) layout sits on the rule row's
  // `bg-muted` background. `bg-background` alone (an earlier fix) wasn't
  // enough in light mode — this theme's `--background`/`--muted` tokens sit
  // at very close lightness values — and in dark mode `--background` and
  // `--muted` are both dark greys that read as "grey on grey" even though
  // they differ numerically, so dark mode gets a real black fill instead.
  // `border-border` (this theme's actual high-contrast border token) is
  // added on top for a theme-proof outline either way; the default
  // `Input`/`<select>` border color (`border-input`) is pale/white-ish here
  // and didn't help.
  const inputClassName =
    layout === "horizontal"
      ? "bg-background dark:bg-black border-border"
      : undefined;

  return (
    <form
      className={
        layout === "horizontal" ? "flex flex-col gap-3" : "flex flex-col gap-2"
      }
      onSubmit={(e) => {
        e.preventDefault();
        const parsedDays = days
          .split(",")
          .map((d) => Number(d.trim()))
          .filter((d) => !Number.isNaN(d));
        props.onSubmit({
          name,
          payeeName,
          memoPattern,
          datePattern: {
            type: "monthly_days",
            days: parsedDays,
            toleranceDays: tolerance,
          },
          lookbackAmount,
          lookbackUnit,
        });
      }}
    >
      <div
        className={
          layout === "horizontal"
            ? "flex flex-nowrap items-start gap-3 overflow-x-auto"
            : "flex flex-col gap-2"
        }
      >
        <div className={fieldClassName}>
          <Label>Rule name</Label>
          <Input
            className={inputClassName}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Main job paycheck"
            required
          />
        </div>
        <div className={fieldClassName}>
          <Label>YNAB payee name</Label>
          <Input
            className={inputClassName}
            value={payeeName}
            onChange={(e) => setPayeeName(e.target.value)}
            placeholder="Acme Corp Payroll*"
            required
          />
          {layout !== "horizontal" && (
            <p className="text-muted-foreground text-xs">
              Use * to match any text — e.g. "Acme Corp Payroll*" matches "Acme
              Corp Payroll" and "Acme Corp Payroll ref#4471".
            </p>
          )}
        </div>
        <div className={fieldClassName}>
          <Label>Memo</Label>
          <Input
            className={inputClassName}
            value={memoPattern}
            onChange={(e) => setMemoPattern(e.target.value)}
            placeholder="* or leave blank"
          />
          {layout !== "horizontal" && (
            <p className="text-muted-foreground text-xs">
              Leave blank to require a blank memo (the default — an unannotated
              transaction). Use * to require any non-blank memo, or a pattern
              like "Split*" to match specific memo text.
            </p>
          )}
        </div>
        <div className={fieldClassName}>
          <Label>Days of Month</Label>
          <Input
            className={inputClassName}
            value={days}
            onChange={(e) => setDays(e.target.value)}
            placeholder="1, 16"
          />
        </div>
        <div className={fieldClassName}>
          <Label>Tolerance (± days)</Label>
          <Input
            className={inputClassName}
            type="number"
            value={tolerance}
            onChange={(e) => setTolerance(Number(e.target.value))}
            min={0}
            max={15}
          />
        </div>
        <div className={fieldClassName}>
          <Label>Look back</Label>
          <div className="flex gap-2">
            <Input
              type="number"
              className={`w-24 ${inputClassName ?? ""}`}
              value={lookbackAmount}
              onChange={(e) => setLookbackAmount(Number(e.target.value))}
              min={1}
              max={3650}
            />
            <select
              className={`rounded-md border px-2 py-1 text-sm ${
                layout === "horizontal"
                  ? "bg-background border-border dark:bg-black"
                  : "border-input bg-transparent"
              }`}
              value={lookbackUnit}
              onChange={(e) => setLookbackUnit(e.target.value as LookbackUnit)}
            >
              <option value="days">Days</option>
              <option value="weeks">Weeks</option>
              <option value="months">Months</option>
            </select>
          </div>
        </div>
      </div>
      <div
        className={
          layout === "horizontal"
            ? "flex items-center justify-between gap-2"
            : "flex gap-2"
        }
      >
        <div className="flex gap-2">
          <Button type="submit" disabled={props.isPending}>
            {props.isPending ? "Saving…" : props.submitLabel}
          </Button>
          {props.onCancel && (
            <Button type="button" onClick={props.onCancel}>
              Cancel
            </Button>
          )}
        </div>
        {layout === "horizontal" && <div>{props.trailingContent}</div>}
      </div>
    </form>
  );
}
