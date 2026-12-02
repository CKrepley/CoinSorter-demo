"use client";

import { useState } from "react";

import type { RouterOutputs } from "@coinsorter/api";
import { Button } from "@coinsorter/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@coinsorter/ui/dialog";
import { Input } from "@coinsorter/ui/input";

import {
  formatGoalDate,
  formatMilliunits,
  goalPeriodSeededAmounts,
  goalTargetTotal,
  nextGoalTargetMonth,
  remainingGoalSeededAmounts,
} from "./goal-category-table";
import type { Category, GoalSeedPeriod } from "./goal-category-table";

// Same tokens as the other features' `_lib/styles.ts` — kept as a local
// literal rather than a shared import, matching that precedent.
const card = "rounded-xl border bg-card shadow-sm";

/** Fixed lead-in order for the first two rows of the 3-across card grid —
 * Bills/Subscriptions/Credit Card Payments, then Provisions/Savings/Funds
 * (swapped Reserves out for Credit Card Payments here 2026-09-01; Reserves
 * now falls into the alphabetical remainder below, same as any other
 * unlisted group). */
const CARD_ORDER = [
  "Bills",
  "Subscriptions",
  "Credit Card Payments",
  "Provisions",
  "Savings",
  "Funds",
];

/** The one group card where a negative category balance (still owed on a
 * card, not yet covered by a payment category) is worth surfacing under the
 * category label — everywhere else a negative balance either can't happen
 * or isn't meaningful the same way. */
const CREDIT_CARD_PAYMENTS_GROUP_NAME = "Credit Card Payments";

/** YNAB's own system group (Uncategorized, Ready to Assign) — never a real
 * category to split paycheck/transaction money into, so it's filtered out
 * entirely before any hide/show logic runs. Deliberately NOT just
 * hide-by-default: that would still let it resurface as an unhide option in
 * "Hidden cards" below, which is exactly what this should never be. */
const INTERNAL_MASTER_CATEGORY_NAME = "Internal Master Category";

/** Categories hidden by default (declutter only, same as any other
 * hide/show toggle) the first time each group renders — the user can still
 * reveal one via "Show N hidden categories", same as any other hidden
 * category. */
const DEFAULT_HIDDEN_CATEGORY_NAMES = ["Uncategorized"];

function EyeIcon() {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} fill="none" aria-hidden="true">
      <path
        d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z"
        stroke="currentColor"
        strokeWidth={1.8}
      />
      <circle cx={12} cy={12} r={2.75} stroke="currentColor" strokeWidth={1.8} />
    </svg>
  );
}

function ResetIcon() {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} fill="none" aria-hidden="true">
      <path
        d="M3 12a9 9 0 1 1 2.64 6.36"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
      />
      <path
        d="M3 20v-6h6"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function LightningIcon() {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} fill="none" aria-hidden="true">
      <path
        d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function dollarsToMilliunits(dollars: string): number {
  const n = Number(dollars);
  if (Number.isNaN(n)) return 0;
  return Math.round(n * 1000);
}

/**
 * Safely evaluates a small arithmetic expression typed into an amount field
 * — digits, decimal points, `+ - * /`, parentheses, and whitespace only. No
 * `eval`/`Function` — a small hand-rolled recursive-descent parser (numbers
 * → unary +/- and parens → `* /` → `+ -`, standard precedence). Returns
 * null for anything that isn't a complete, valid expression (a plain number
 * like "50" is just a one-term expression, so this also covers ordinary
 * typing — a bare invalid string like "" or "abc" falls through to null).
 */
export function evaluateMathExpression(input: string): number | null {
  const trimmed = input.trim();
  if (trimmed === "" || !/^[0-9+\-*/(). \t]+$/.test(trimmed)) return null;

  let pos = 0;
  const peek = () => trimmed[pos];
  const isDigit = (c: string | undefined) => c != null && c >= "0" && c <= "9";
  const skipSpace = () => {
    while (peek() === " " || peek() === "\t") pos++;
  };

  function parseNumber(): number | null {
    skipSpace();
    const start = pos;
    let sawDigit = false;
    while (isDigit(peek())) {
      pos++;
      sawDigit = true;
    }
    if (peek() === ".") {
      pos++;
      while (isDigit(peek())) {
        pos++;
        sawDigit = true;
      }
    }
    return sawDigit ? Number(trimmed.slice(start, pos)) : null;
  }

  function parseFactor(): number | null {
    skipSpace();
    if (peek() === "(") {
      pos++;
      const value = parseExpression();
      skipSpace();
      if (value == null || peek() !== ")") return null;
      pos++;
      return value;
    }
    if (peek() === "-") {
      pos++;
      const value = parseFactor();
      return value == null ? null : -value;
    }
    if (peek() === "+") {
      pos++;
      return parseFactor();
    }
    return parseNumber();
  }

  function parseTerm(): number | null {
    let value = parseFactor();
    if (value == null) return null;
    for (;;) {
      skipSpace();
      const op = peek();
      if (op !== "*" && op !== "/") break;
      pos++;
      const rhs = parseFactor();
      if (rhs == null) return null;
      value = op === "*" ? value * rhs : value / rhs;
    }
    return value;
  }

  function parseExpression(): number | null {
    let value = parseTerm();
    if (value == null) return null;
    for (;;) {
      skipSpace();
      const op = peek();
      if (op !== "+" && op !== "-") break;
      pos++;
      const rhs = parseTerm();
      if (rhs == null) return null;
      value = op === "+" ? value + rhs : value - rhs;
    }
    return value;
  }

  const result = parseExpression();
  skipSpace();
  return result != null && pos === trimmed.length ? result : null;
}

/** Reformats a dollar-string input to always show two decimal places on
 * commit (Enter or blur) — e.g. "50" → "50.00". Evaluates a typed math
 * expression first (e.g. "19.99+ .01" → "20.00", "19.99 + 300 - 16.49" →
 * "303.50"), so a quick adjustment can be typed straight after the current
 * amount instead of retyping the whole new total — see
 * `evaluateMathExpression`. Blank/unparseable input passes through
 * unchanged. Same idea as `exchange/_components/money-input.tsx`'s
 * `toTwoDecimals`, kept as a separate copy since this one speaks plain
 * dollar strings rather than that component's milliunits-in/milliunits-out
 * interface. */
export function toTwoDecimals(dollars: string): string {
  const evaluated = evaluateMathExpression(dollars);
  return evaluated != null ? evaluated.toFixed(2) : dollars;
}

/**
 * Category display order within a group card: goals with a target date
 * first (soonest date first — the ISO "YYYY-MM-DD" string sorts correctly
 * as plain text), then goals without a date ordered by goal amount
 * descending, then non-goal categories alphabetically. Goal presence/amount
 * is `goalTargetTotal`, not raw `goalTarget` — a by-date goal tied to a real
 * payoff account (e.g. a credit card's "pay off by this date" goal) reports
 * `goalTarget: 0` and only carries its real total via
 * `goalOverallFunded`/`goalOverallLeft` (see that function's doc comment);
 * treating that as "no goal" here previously bumped it to the back of the
 * card, alphabetical among categories with no goal at all.
 */
function compareCategoriesForDisplay(a: Category, b: Category): number {
  const aTarget = goalTargetTotal(a);
  const bTarget = goalTargetTotal(b);
  const aHasDate = !!aTarget && !!a.goalTargetMonth;
  const bHasDate = !!bTarget && !!b.goalTargetMonth;
  // Sort by the *next* occurrence, not the raw stored date — a recurring
  // goal's stored date can lag today by whole cadence periods (see
  // `nextGoalTargetMonth`), and sorting on the stale value would bubble an
  // overdue-looking goal to the front even though its real next due date is
  // further out than plenty of soon-due goals below it.
  if (aHasDate && bHasDate) {
    const aNext = nextGoalTargetMonth(a.goalTargetMonth!, a.goalCadence, a.goalCadenceFrequency);
    const bNext = nextGoalTargetMonth(b.goalTargetMonth!, b.goalCadence, b.goalCadenceFrequency);
    return aNext.localeCompare(bNext);
  }
  if (aHasDate !== bHasDate) return aHasDate ? -1 : 1;

  const aHasGoal = !!aTarget;
  const bHasGoal = !!bTarget;
  if (aHasGoal && bHasGoal) return bTarget - aTarget;
  if (aHasGoal !== bHasGoal) return aHasGoal ? -1 : 1;

  return a.name.localeCompare(b.name);
}

/** Flips one id's membership in a hidden-id set — shared by every hide/unhide
 * toggle (category or whole group) in both `DistributeForm` and
 * `RuleTemplateForm`, which each own their own hidden-id state so it can be
 * seeded from and saved back to a rule's template. */
export function toggleSetMember(set: Set<string>, id: string): Set<string> {
  const next = new Set(set);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

type CategoryGroups = NonNullable<
  RouterOutputs["distribution"]["categories"]["list"]
>["categoryGroups"];

/**
 * The "Hide Unassigned" button's logic — hides every category that has no
 * dollar amount entered, then hides a whole group card too once every one of
 * its categories ends up hidden (matches what clicking that card's own Hide
 * button would do). Purely additive to both sets, same as every other
 * hide/unhide action here — it only ever hides more, never un-hides
 * something the user (or a prior call) already hid; "Show All" is the one
 * action that resets both sets back to empty. Mirrors the same group/
 * category filtering `CategorySplitGrid` itself renders (skips YNAB-hidden
 * categories/groups and the Internal Master Category) so it never tries to
 * hide something that isn't actually shown.
 */
export function hideUnassignedAmounts(
  categoryGroups: CategoryGroups | undefined,
  amounts: Record<string, string>,
  hiddenCategoryIds: Set<string>,
  hiddenCategoryGroupIds: Set<string>,
): { hiddenCategoryIds: Set<string>; hiddenCategoryGroupIds: Set<string> } {
  const nextCategoryIds = new Set(hiddenCategoryIds);
  const nextGroupIds = new Set(hiddenCategoryGroupIds);
  for (const group of categoryGroups ?? []) {
    if (group.hidden || group.name === INTERNAL_MASTER_CATEGORY_NAME) continue;
    const visibleCategories = group.categories.filter((c) => !c.hidden);
    if (visibleCategories.length === 0) continue;
    for (const cat of visibleCategories) {
      if (dollarsToMilliunits(amounts[cat.id] ?? "") === 0) nextCategoryIds.add(cat.id);
    }
    if (visibleCategories.every((cat) => nextCategoryIds.has(cat.id))) {
      nextGroupIds.add(group.id);
    }
  }
  return { hiddenCategoryIds: nextCategoryIds, hiddenCategoryGroupIds: nextGroupIds };
}

/**
 * Every category id currently "visible" for a bulk action like
 * `QuickActionsButton`'s Scale/Split — same visibility definition
 * `hideUnassignedAmounts` already uses (skips YNAB-hidden categories/
 * groups, the Internal Master Category group, and anything in
 * `hiddenCategoryIds`/`hiddenCategoryGroupIds`). Pass `onlyGroupId` to scope
 * to one group's own categories (the per-card ⚡ button) instead of every
 * shown group (the page-level "Quick" button).
 */
export function visibleCategoryIds(
  categoryGroups: CategoryGroups | undefined,
  hiddenCategoryIds: Set<string>,
  hiddenCategoryGroupIds: Set<string>,
  onlyGroupId?: string,
): string[] {
  const ids: string[] = [];
  for (const group of categoryGroups ?? []) {
    if (group.hidden || group.name === INTERNAL_MASTER_CATEGORY_NAME) continue;
    if (onlyGroupId != null && group.id !== onlyGroupId) continue;
    if (hiddenCategoryGroupIds.has(group.id)) continue;
    for (const cat of group.categories) {
      if (cat.hidden || hiddenCategoryIds.has(cat.id)) continue;
      ids.push(cat.id);
    }
  }
  return ids;
}

/**
 * A small modal offering two bulk actions over whatever's currently
 * "visible" (see `visibleCategoryIds`) — **Scale**, multiplying every
 * visible category's current amount by a percentage (starting at 100, i.e.
 * no change), and **Split**, *adding* an even share of a single dollar
 * total to every visible category's existing amount (remainder cents land
 * on the first few categories so the shares always sum to exactly the
 * entered total) — additive, not a replacement, so splitting $100 across
 * categories that already have money in them tops each one up by its share
 * rather than overwriting what was there.
 * Rendered two ways: as the labeled "Quick" button in a modal's own button
 * row (`onlyGroupId` unset — every shown group) and as each group card's
 * own small ⚡ icon (`onlyGroupId` set — just that group), sharing this one
 * implementation so both stay in sync.
 */
export function QuickActionsButton({
  categoryGroups,
  amounts,
  onChangeAmount,
  hiddenCategoryIds,
  hiddenCategoryGroupIds,
  onlyGroupId,
  scopeLabel,
  iconOnly = false,
}: {
  categoryGroups: CategoryGroups | undefined;
  amounts: Record<string, string>;
  onChangeAmount: (categoryId: string, value: string) => void;
  hiddenCategoryIds: Set<string>;
  hiddenCategoryGroupIds: Set<string>;
  /** Scope to one group's own categories instead of every shown group. */
  onlyGroupId?: string;
  /** What the dialog calls the scope in its helper text — a group name when
   * `onlyGroupId` is set, otherwise something like "every shown group". */
  scopeLabel: string;
  /** Icon-only trigger (the group card's ⚡ button) instead of a labeled
   * "Quick" button. */
  iconOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [scalePercent, setScalePercent] = useState("100");
  const [splitAmount, setSplitAmount] = useState("0.00");

  const categoryIds = visibleCategoryIds(
    categoryGroups,
    hiddenCategoryIds,
    hiddenCategoryGroupIds,
    onlyGroupId,
  );

  const applyScale = () => {
    const factor = Number(scalePercent) / 100;
    if (Number.isNaN(factor)) return;
    for (const id of categoryIds) {
      const currentMilliunits = dollarsToMilliunits(amounts[id] ?? "");
      onChangeAmount(id, ((Math.round(currentMilliunits * factor)) / 1000).toFixed(2));
    }
    setOpen(false);
  };

  const applySplit = () => {
    if (categoryIds.length === 0) return;
    // Work in whole cents so the shares always sum to exactly the entered
    // total — a plain milliunits/N division can leave the sum a fraction of
    // a cent off after every category rounds to 2 decimals on its own. Adds
    // each share to whatever's already in the field, rather than replacing
    // it — "split $X across these" means everyone gets X/N more, not that
    // existing amounts get overwritten.
    const totalCents = Math.round(dollarsToMilliunits(splitAmount) / 10);
    const n = categoryIds.length;
    const baseCents = Math.floor(totalCents / n);
    const remainderCents = totalCents - baseCents * n;
    categoryIds.forEach((id, i) => {
      const shareCents = baseCents + (i < remainderCents ? 1 : 0);
      const currentMilliunits = dollarsToMilliunits(amounts[id] ?? "");
      const newMilliunits = currentMilliunits + shareCents * 10;
      onChangeAmount(id, (newMilliunits / 1000).toFixed(2));
    });
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {iconOnly ? (
          <button
            type="button"
            aria-label={`Quick actions for ${scopeLabel}`}
            title={`Quick actions for ${scopeLabel}`}
            className="text-muted-foreground hover:text-foreground hover:bg-accent rounded-md p-1.5 transition-colors"
          >
            <LightningIcon />
          </button>
        ) : (
          <Button size="sm">Quick</Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Quick Actions</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <span className="w-14 text-sm font-medium">Scale</span>
            <span className="relative flex-1">
              <Input
                type="text"
                inputMode="decimal"
                className="pr-7"
                value={scalePercent}
                onChange={(e) => setScalePercent(e.target.value)}
              />
              <span className="text-muted-foreground pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm">
                %
              </span>
            </span>
            <Button size="sm" disabled={categoryIds.length === 0} onClick={applyScale}>
              Apply
            </Button>
          </div>
          <div className="flex items-center gap-3">
            <span className="w-14 text-sm font-medium">Split</span>
            <span className="relative flex-1">
              <span className="text-muted-foreground pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm">
                $
              </span>
              <Input
                type="text"
                inputMode="decimal"
                className="pl-6"
                value={splitAmount}
                onChange={(e) => setSplitAmount(e.target.value)}
                onBlur={(e) => setSplitAmount(toTwoDecimals(e.target.value))}
              />
            </span>
            <Button size="sm" disabled={categoryIds.length === 0} onClick={applySplit}>
              Apply
            </Button>
          </div>
          <p className="text-muted-foreground text-xs">
            {categoryIds.length === 0
              ? `No visible categories in ${scopeLabel}.`
              : `Applies to the ${categoryIds.length} categor${categoryIds.length === 1 ? "y" : "ies"} currently visible in ${scopeLabel}.`}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Every amount for a hidden category treated as 0 — one directly hidden, or
 * one whose whole group card is hidden (hiding every category inside it,
 * even ones never individually toggled). A *live/derived* view, not a
 * destructive edit — the caller's underlying `amounts` state is untouched,
 * so un-hiding brings back whatever was there before. Callers should use
 * this (not the raw `amounts` map) for any total, stat, or real submission
 * payload — `CategorySplitGrid` already applies it internally for its own
 * card/grand totals; a caller building its own summary stat or `.mutate()`
 * payload from `amounts` needs to apply it too.
 */
export function effectiveAmounts(
  categoryGroups: CategoryGroups | undefined,
  amounts: Record<string, string>,
  hiddenCategoryIds: Set<string>,
  hiddenCategoryGroupIds: Set<string>,
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const group of categoryGroups ?? []) {
    const groupHidden = hiddenCategoryGroupIds.has(group.id);
    for (const cat of group.categories) {
      const value = amounts[cat.id];
      if (value === undefined) continue;
      next[cat.id] = groupHidden || hiddenCategoryIds.has(cat.id) ? "0.00" : value;
    }
  }
  return next;
}

/**
 * Per-category dollar inputs, grouped by YNAB category group — shared by
 * `DistributeForm` (splitting a real match), `RuleTemplateForm` (a rule's
 * reusable starting-point split), and `DirectDistributeForm` (a
 * transaction-triggered distribution). Shows every group YNAB itself hasn't
 * hidden; there's no app-level blocklist here — see HANDOFF.md for why one
 * used to exist and was removed.
 *
 * Hidden state (whole group cards and individual category fields) is purely
 * a declutter toggle over what's *shown*, but a hidden category's amount no
 * longer counts toward this grid's own card/grand totals — see
 * `effectiveAmounts`. It's controlled by the caller so it can be seeded from
 * and saved back to `PaycheckRule.hiddenCategoryGroupIds`/`hiddenCategoryIds`.
 */
export function CategorySplitGrid({
  categoryGroups,
  amounts,
  onChangeAmount,
  hiddenCategoryIds,
  onToggleCategoryHidden,
  hiddenCategoryGroupIds,
  onToggleCategoryGroupHidden,
}: {
  categoryGroups: CategoryGroups | undefined;
  amounts: Record<string, string>;
  onChangeAmount: (categoryId: string, value: string) => void;
  hiddenCategoryIds: Set<string>;
  onToggleCategoryHidden: (categoryId: string) => void;
  hiddenCategoryGroupIds: Set<string>;
  onToggleCategoryGroupHidden: (categoryGroupId: string) => void;
}) {
  // Categories default-hidden by name (e.g. "Uncategorized") that the user
  // has manually revealed this time the grid is mounted — separate from
  // `hiddenCategoryIds`, which is caller-controlled and persisted; this is
  // purely local declutter state, same lifetime as the grid itself.
  const [revealedDefaultHiddenIds, setRevealedDefaultHiddenIds] = useState<Set<string>>(
    () => new Set(),
  );
  const isDefaultHidden = (cat: { id: string; name: string }) =>
    DEFAULT_HIDDEN_CATEGORY_NAMES.includes(cat.name) && !revealedDefaultHiddenIds.has(cat.id);

  const groups = (categoryGroups ?? [])
    // "Internal Master Category" is YNAB's own system group (Uncategorized,
    // Ready to Assign) — never a real category to split money into, so it's
    // excluded entirely rather than just hide-by-default: it must never
    // show up as a card OR as an unhide option in "Hidden cards" below.
    .filter((g) => !g.hidden && g.name !== INTERNAL_MASTER_CATEGORY_NAME)
    .map((group) => ({
      group,
      visibleCategories: group.categories
        .filter((c) => !c.hidden)
        .sort(compareCategoriesForDisplay),
    }))
    .filter((g) => g.visibleCategories.length > 0)
    .sort((a, b) => {
      const aIndex = CARD_ORDER.indexOf(a.group.name);
      const bIndex = CARD_ORDER.indexOf(b.group.name);
      if (aIndex === -1 && bIndex === -1) return a.group.name.localeCompare(b.group.name);
      if (aIndex === -1) return 1;
      if (bIndex === -1) return -1;
      return aIndex - bIndex;
    });
  const shownGroups = groups.filter((g) => !hiddenCategoryGroupIds.has(g.group.id));
  const hiddenGroups = groups.filter((g) => hiddenCategoryGroupIds.has(g.group.id));

  // A hidden category's (or hidden group's) amount counts as 0 for every
  // total below — see `effectiveAmounts`.
  const effective = effectiveAmounts(categoryGroups, amounts, hiddenCategoryIds, hiddenCategoryGroupIds);

  // Denominator for each card's "(X%)" — every group's effective amounts,
  // shown or hidden card alike (a hidden card's own total is already 0).
  const grandTotalMilliunits = groups.reduce(
    (sum, g) =>
      sum + g.visibleCategories.reduce((s, cat) => s + dollarsToMilliunits(effective[cat.id] ?? ""), 0),
    0,
  );

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="grid w-full grid-cols-1 gap-6 sm:grid-cols-3">
        {shownGroups.map(({ group, visibleCategories }) => {
          const shownCategories = visibleCategories.filter(
            (c) => !hiddenCategoryIds.has(c.id) && !isDefaultHidden(c),
          );
          const hiddenCount = visibleCategories.length - shownCategories.length;
          const groupTotalMilliunits = visibleCategories.reduce(
            (sum, cat) => sum + dollarsToMilliunits(effective[cat.id] ?? ""),
            0,
          );

          // Same seeding functions the page-level Weekly/Bi-Weekly/Monthly/
          // Remaining Goal buttons use, but scoped to just this one group —
          // `onChangeAmount` per returned entry (a *merge*, not
          // `setAmounts(seeded)`), so a category with no goal for that
          // period, or any category in a different card, is left untouched
          // rather than wiped the way the page-level buttons' full reseed
          // would.
          const applyGroupPeriod = (period: GoalSeedPeriod) => {
            const seeded = goalPeriodSeededAmounts(
              [group],
              hiddenCategoryGroupIds,
              hiddenCategoryIds,
              period,
            );
            for (const [categoryId, value] of Object.entries(seeded)) {
              onChangeAmount(categoryId, value);
            }
          };
          const applyGroupRemaining = () => {
            const seeded = remainingGoalSeededAmounts(
              [group],
              hiddenCategoryGroupIds,
              hiddenCategoryIds,
            );
            for (const [categoryId, value] of Object.entries(seeded)) {
              onChangeAmount(categoryId, value);
            }
          };

          return (
            <div key={group.id} className={`${card} flex flex-col gap-2 p-4`}>
              <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
                <h3 className="justify-self-start font-semibold whitespace-nowrap">
                  {group.name}
                </h3>
                <span className="text-muted-foreground justify-self-center text-sm whitespace-nowrap tabular-nums">
                  {formatMilliunits(groupTotalMilliunits)}
                  {grandTotalMilliunits > 0 &&
                    ` (${Math.round((groupTotalMilliunits / grandTotalMilliunits) * 100)}%)`}
                </span>
                <div className="flex items-center justify-self-end gap-1.5">
                  <QuickActionsButton
                    categoryGroups={categoryGroups}
                    amounts={amounts}
                    onChangeAmount={onChangeAmount}
                    hiddenCategoryIds={hiddenCategoryIds}
                    hiddenCategoryGroupIds={hiddenCategoryGroupIds}
                    onlyGroupId={group.id}
                    scopeLabel={group.name}
                    iconOnly
                  />
                  <button
                    type="button"
                    aria-label={`Reset ${group.name} amounts`}
                    title={`Reset ${group.name} amounts`}
                    className="text-muted-foreground hover:text-foreground hover:bg-accent rounded-md p-1.5 transition-colors"
                    onClick={() => {
                      for (const cat of visibleCategories) onChangeAmount(cat.id, "");
                    }}
                  >
                    <ResetIcon />
                  </button>
                  <button
                    type="button"
                    aria-label={`Hide ${group.name} card`}
                    title={`Hide ${group.name} card`}
                    className="text-muted-foreground hover:text-foreground hover:bg-accent rounded-md p-1.5 transition-colors"
                    onClick={() => onToggleCategoryGroupHidden(group.id)}
                  >
                    <EyeIcon />
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1">
                <Button
                  size="sm"
                  className="h-6 rounded-sm px-1.5 text-[10px]"
                  title={`Fill ${group.name} from weekly goals`}
                  onClick={() => applyGroupPeriod("weekly")}
                >
                  Weekly Goals
                </Button>
                <Button
                  size="sm"
                  className="h-6 rounded-sm px-1.5 text-[10px]"
                  title={`Fill ${group.name} from bi-weekly goals`}
                  onClick={() => applyGroupPeriod("biweekly")}
                >
                  Bi-Weekly Goals
                </Button>
                <Button
                  size="sm"
                  className="h-6 rounded-sm px-1.5 text-[10px]"
                  title={`Fill ${group.name} from monthly goals`}
                  onClick={() => applyGroupPeriod("monthly")}
                >
                  Monthly Goals
                </Button>
                <Button
                  size="sm"
                  className="h-6 rounded-sm px-1.5 text-[10px]"
                  title={`Fill ${group.name} with what's remaining to each goal`}
                  onClick={applyGroupRemaining}
                >
                  Remaining Goal
                </Button>
              </div>
              <ul className="flex flex-col gap-1 pl-2">
                {shownCategories.map((cat, catIndex) => {
                  const target = goalTargetTotal(cat);
                  return (
                    <li
                      key={cat.id}
                      className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-0.5"
                    >
                      <div className="row-start-1">
                        <p className="whitespace-nowrap">
                          {cat.name}
                          {!!target && cat.goalTargetMonth && (
                            <>
                              {" - "}
                              <span className="text-cyan-600 text-[0.8269rem]">
                                {formatGoalDate(
                                  nextGoalTargetMonth(
                                    cat.goalTargetMonth,
                                    cat.goalCadence,
                                    cat.goalCadenceFrequency,
                                  ),
                                )}
                              </span>
                            </>
                          )}
                        </p>
                        {group.name === CREDIT_CARD_PAYMENTS_GROUP_NAME && cat.balance < 0 && (
                          <p className="text-destructive whitespace-nowrap text-[0.8269rem]">
                            {formatMilliunits(cat.balance)}
                          </p>
                        )}
                      </div>
                      {!!target &&
                          (() => {
                            // Deliberately NOT `cat.goalUnderFunded` — for a
                            // repeating goal (cadence set) YNAB scopes that
                            // to the current cycle's own funded amount,
                            // which can differ from the category's actual
                            // balance (carryover from a prior cycle counts
                            // toward balance but not toward "funded"). This
                            // row visually reads as Goal − Funded = Remaining,
                            // so the funded/remaining figures need to
                            // actually be that subtraction to not look wrong.
                            //
                            // A real `goalTarget` funds up via the category's
                            // own `balance`; the `goalOverallLeft`-derived
                            // fallback total (see `goalTargetTotal`) instead
                            // has its own already-correct funded/left split
                            // via `goalOverallFunded`/`goalOverallLeft` —
                            // `balance` isn't a reliable stand-in for
                            // "funded so far" there.
                            const funded = cat.goalTarget
                              ? Math.max(0, cat.balance)
                              : Math.max(0, cat.goalOverallFunded ?? 0);
                            const remaining = cat.goalTarget
                              ? Math.max(0, target - Math.max(0, cat.balance))
                              : Math.max(0, cat.goalOverallLeft ?? 0);
                            return (
                              <p className="col-span-2 row-start-2 grid grid-cols-3 gap-2 whitespace-nowrap text-[0.8269rem] tabular-nums">
                                <span
                                  className={
                                    remaining > 0 ? "text-destructive" : "text-green-600"
                                  }
                                >
                                  <span className="mr-1 text-[0.65rem] uppercase text-gray-800 dark:text-gray-200">Goal:</span>
                                  {formatMilliunits(target)}
                                </span>
                                <span>
                                  {funded > 0 && (
                                    <>
                                      <span className="mr-1 text-[0.65rem] uppercase text-gray-800 dark:text-gray-200">Fund:</span>
                                      {formatMilliunits(funded)}
                                    </>
                                  )}
                                </span>
                                <span className="text-muted-foreground">
                                  <span className="mr-1 text-[0.65rem] uppercase text-gray-800 dark:text-gray-200">Remaining:</span>
                                  {formatMilliunits(remaining)}
                                </span>
                              </p>
                            );
                          })()}
                      <div className="col-start-2 row-start-1 flex items-center gap-2">
                        <span className="relative">
                          <span className="text-muted-foreground pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm">
                            $
                          </span>
                          <Input
                            type="text"
                            inputMode="decimal"
                            className="w-28 pl-6 text-right tabular-nums"
                            value={amounts[cat.id] ?? ""}
                            onChange={(e) => onChangeAmount(cat.id, e.target.value)}
                            onBlur={(e) => onChangeAmount(cat.id, toTwoDecimals(e.target.value))}
                            onKeyDown={(e) => {
                              // Commit (and evaluate — see `toTwoDecimals`)
                              // on Enter, same as blur, so typing e.g.
                              // "19.99+ .01" or "+ 300 - 16.49" against
                              // whatever's already in the field and pressing
                              // Enter lands the computed total without
                              // having to click away first.
                              if (e.key === "Enter") {
                                e.preventDefault();
                                onChangeAmount(cat.id, toTwoDecimals(e.currentTarget.value));
                              }
                            }}
                            placeholder="0.00"
                          />
                        </span>
                        <button
                          type="button"
                          aria-label={`Hide ${cat.name}`}
                          title={`Hide ${cat.name}`}
                          className="text-muted-foreground hover:text-foreground hover:bg-accent rounded-md p-1.5 transition-colors"
                          onClick={() => onToggleCategoryHidden(cat.id)}
                        >
                          <EyeIcon />
                        </button>
                      </div>
                      {catIndex < shownCategories.length - 1 && (
                        <hr className="col-span-2 row-start-3 mx-auto mt-1.5 w-4/5 border-gray-200 dark:border-gray-700" />
                      )}
                    </li>
                  );
                })}
              </ul>
              {hiddenCount > 0 && (
                <button
                  type="button"
                  className="text-muted-foreground pl-2 text-left text-xs underline"
                  onClick={() => {
                    for (const cat of visibleCategories) {
                      if (hiddenCategoryIds.has(cat.id)) onToggleCategoryHidden(cat.id);
                    }
                    setRevealedDefaultHiddenIds((prev) => {
                      const next = new Set(prev);
                      for (const cat of visibleCategories) next.add(cat.id);
                      return next;
                    });
                  }}
                >
                  Show {hiddenCount} hidden {hiddenCount === 1 ? "category" : "categories"}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {hiddenGroups.length > 0 && (
        <p className="text-muted-foreground max-w-full text-center text-xs">
          Hidden cards:{" "}
          {hiddenGroups.map(({ group }, i) => (
            <span key={group.id}>
              {i > 0 && ", "}
              <button
                type="button"
                className="underline"
                onClick={() => onToggleCategoryGroupHidden(group.id)}
              >
                {group.name}
              </button>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
