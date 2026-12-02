"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { RouterOutputs } from "@coinsorter/api";
import { DistributionSubmissionSchema } from "@coinsorter/validators";
import { Button } from "@coinsorter/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@coinsorter/ui/dialog";

import { useLocalTestingStatus } from "../../_components/settings-menu";
import { useTRPC } from "~/trpc/react";
import { useCategoryCache } from "./category-cache";
import {
  CategorySplitGrid,
  dollarsToMilliunits,
  effectiveAmounts,
  hideUnassignedAmounts,
  QuickActionsButton,
  toggleSetMember,
} from "./category-split-grid";
import {
  formatMilliunits,
  goalPeriodSeededAmounts,
  remainingGoalSeededAmounts,
  useBudgetAdaptationLayer,
  withComputedFundsGoals,
} from "./goal-category-table";

type PaycheckRule = RouterOutputs["paycheck"]["rules"]["list"][number];

/** One labeled figure in the sticky header's summary row — same component
 * as `DirectDistributeForm`'s, kept as its own local copy rather than a
 * shared import (small enough that duplicating it is simpler than a new
 * shared module just for this). `tone` only ever flags a genuine problem
 * state (negative "Still Available," i.e. assigned more than there is) —
 * a positive/zero remaining amount is expected mid-edit and shouldn't read
 * as an error. */
function SummaryStat({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: string;
  tone?: "positive" | "negative" | "neutral";
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
        {label}
      </span>
      <span
        className={`text-lg font-semibold tabular-nums ${
          tone === "negative" ? "text-destructive" : tone === "positive" ? "text-green-600" : ""
        }`}
      >
        {value}
      </span>
    </div>
  );
}

/** The rule's saved template, if it has one — the "Default" starting point,
 * both on first load and whenever the user asks to reset back to it. Empty
 * amounts (not null) when the rule has no template, so "Default" can still
 * usefully clear the hidden-id sets back to the rule's own even without a
 * saved split. */
function templateDefaultState(rule: PaycheckRule | undefined): {
  amounts: Record<string, string>;
  hiddenCategoryIds: Set<string>;
  hiddenCategoryGroupIds: Set<string>;
} {
  const amounts: Record<string, string> = {};
  for (const split of rule?.templateSplits ?? []) {
    amounts[split.categoryId] = (split.amountMilliunits / 1000).toFixed(2);
  }
  return {
    amounts,
    hiddenCategoryIds: new Set(rule?.hiddenCategoryIds ?? []),
    hiddenCategoryGroupIds: new Set(rule?.hiddenCategoryGroupIds ?? []),
  };
}

/**
 * The paycheck-splitting form for a single match: per-category dollar
 * inputs, sum validation, and the "Apply Distribution" submit. Shared by the
 * standalone `/distribution/[matchId]` route and `MatchRow`'s inline Dialog
 * on `/distribution` so both stay in sync with one implementation. If the
 * match's rule has a saved template (see `RuleTemplateForm`), the amounts
 * start pre-filled from it instead of blank — same starting point the
 * "Default" button re-pulls on demand. Layout matches
 * `DirectDistributeForm` (the home page's "Ready to Assign" distribute
 * modal): a sticky header with a 3-stat summary row and a right-aligned
 * Reset/Default/Preview button row.
 */
export function DistributeForm({
  matchId,
  onApplied,
}: {
  matchId: string;
  onApplied?: () => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const match = useQuery(trpc.paycheck.matches.byId.queryOptions({ id: matchId }));
  const rules = useQuery(trpc.paycheck.rules.list.queryOptions());
  const { categories } = useCategoryCache();
  // The Weekly/Bi-Weekly/Monthly/Remaining Goal buttons below seed a Funds
  // category from this instead of its own real YNAB goal — see
  // `withComputedFundsGoals`'s doc comment.
  const fundsSpendingWires = useQuery(trpc.reservoir.wires.list.queryOptions());
  const budgetAdaptation = useBudgetAdaptationLayer();

  // categoryId -> dollar-string input value
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const handleChangeAmount = (categoryId: string, value: string) =>
    setAmounts((prev) => ({ ...prev, [categoryId]: value }));
  // Which whole category cards / individual fields start collapsed —
  // declutter only, seeded from the rule's saved template below.
  const [hiddenCategoryIds, setHiddenCategoryIds] = useState<Set<string>>(new Set());
  const [hiddenCategoryGroupIds, setHiddenCategoryGroupIds] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const localTesting = useLocalTestingStatus();

  const rule = rules.data?.find((r) => r.id === match.data?.paycheckRuleId);

  // Pre-fill once from the match's rule template, if it has one — only on
  // first load (never overwrites amounts/hidden state the user has already
  // touched); re-pullable anytime via the "Default" button below.
  const seededFromTemplate = useRef(false);
  useEffect(() => {
    if (seededFromTemplate.current) return;
    if (!match.data || !rules.data) return;
    seededFromTemplate.current = true;
    const defaults = templateDefaultState(rule);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAmounts(defaults.amounts);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHiddenCategoryIds(defaults.hiddenCategoryIds);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHiddenCategoryGroupIds(defaults.hiddenCategoryGroupIds);
  }, [match.data, rules.data, rule]);

  const apply = useMutation(
    trpc.distribution.apply.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries(trpc.distribution.log.list.queryFilter());
        // The category cache's Assigned/Balance figures include a local-only
        // overlay of previewed distributions (see `getCachedCategories`) —
        // refetch so the app-side result of this one shows up everywhere
        // categories are displayed, without a real "Refresh from YNAB".
        void queryClient.invalidateQueries(trpc.distribution.categories.list.queryFilter());
        setConfirmOpen(false);
        onApplied?.();
      },
    }),
  );

  // Funds categories get their computed goal (see `withComputedFundsGoals`)
  // instead of their own real one — feeds the goal quick-fill buttons below
  // *and* `CategorySplitGrid`'s own per-category goal display, so a Funds
  // category shows the same goal line every other category with a real goal
  // already shows.
  const effectiveCategoryGroups = categories.data
    ? withComputedFundsGoals(categories.data.categoryGroups, fundsSpendingWires.data, {
        overrideMonthlyById: budgetAdaptation.overrideMonthlyById,
        scalar: budgetAdaptation.scalar,
      })
    : undefined;

  const submission = useMemo(() => {
    if (!match.data) return null;
    // A hidden category's (or hidden group's) amount counts as 0 — see
    // `effectiveAmounts` — both for what's actually submitted here and for
    // the "Assigned"/"Still Available" stats below.
    const effectiveAmts = effectiveAmounts(
      effectiveCategoryGroups,
      amounts,
      hiddenCategoryIds,
      hiddenCategoryGroupIds,
    );
    const splits = Object.entries(effectiveAmts)
      .map(([ynabCategoryId, dollars]) => {
        const amountMilliunits = dollarsToMilliunits(dollars);
        const cat = categories.data?.categoryGroups
          .flatMap((g) => g.categories)
          .find((c) => c.id === ynabCategoryId);
        const balanceBeforeMilliunits = cat?.balance ?? 0;
        return {
          ynabCategoryId,
          ynabCategoryGroupId: cat?.categoryGroupId,
          categoryNameSnapshot: cat?.name ?? "",
          amountMilliunits,
          balanceBeforeMilliunits,
          balanceAfterMilliunits: balanceBeforeMilliunits + amountMilliunits,
        };
      })
      .filter((s) => s.amountMilliunits !== 0);

    // The submission's total is whatever's actually been allocated, not
    // necessarily the full paycheck amount — a partial distribution (some
    // categories now, the rest later) is allowed. `DistributionSubmissionSchema`
    // requires the splits to sum to this total, which they trivially do by
    // construction; it also requires at least one split, which is what keeps
    // the Distribute button disabled at a $0 allocation.
    const totalAmountMilliunits = splits.reduce(
      (acc, s) => acc + s.amountMilliunits,
      0,
    );

    return {
      paycheckRuleMatchId: match.data.id,
      totalAmountMilliunits,
      splits,
    };
  }, [
    amounts,
    match.data,
    categories.data,
    effectiveCategoryGroups,
    hiddenCategoryIds,
    hiddenCategoryGroupIds,
  ]);

  const validation = submission
    ? DistributionSubmissionSchema.safeParse(submission)
    : null;

  const sumMilliunits = Object.values(
    effectiveAmounts(effectiveCategoryGroups, amounts, hiddenCategoryIds, hiddenCategoryGroupIds),
  ).reduce((acc, v) => acc + dollarsToMilliunits(v), 0);

  if (match.isLoading || categories.isLoading) {
    return <p className="text-muted-foreground text-sm">Loading…</p>;
  }

  if (!match.data) {
    return <p className="text-muted-foreground text-sm">Match not found.</p>;
  }

  const remaining = match.data.amountMilliunits - sumMilliunits;

  return (
    <div className="flex flex-col gap-6">
      <div className="bg-muted sticky top-0 z-10 -mx-6 flex flex-col gap-4 rounded-b-lg px-6 py-4 shadow-md">
        <div className="grid grid-cols-3 gap-4">
          <SummaryStat
            label="Amount to Distribute"
            value={formatMilliunits(match.data.amountMilliunits)}
          />
          <SummaryStat label="Assigned" value={formatMilliunits(sumMilliunits)} />
          <SummaryStat
            label="Still Available"
            value={formatMilliunits(remaining)}
            tone={remaining < 0 ? "negative" : remaining === 0 ? "positive" : "neutral"}
          />
        </div>

        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-t pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={() => {
                setHiddenCategoryIds(new Set());
                setHiddenCategoryGroupIds(new Set());
              }}
            >
              Show All
            </Button>
            <Button
              size="sm"
              disabled={!categories.data}
              onClick={() => {
                if (!categories.data) return;
                const next = hideUnassignedAmounts(
                  categories.data.categoryGroups,
                  amounts,
                  hiddenCategoryIds,
                  hiddenCategoryGroupIds,
                );
                setHiddenCategoryIds(next.hiddenCategoryIds);
                setHiddenCategoryGroupIds(next.hiddenCategoryGroupIds);
              }}
            >
              Hide Unassigned
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button
              size="sm"
              disabled={!effectiveCategoryGroups}
              onClick={() => {
                if (effectiveCategoryGroups) {
                  setAmounts(
                    goalPeriodSeededAmounts(
                      effectiveCategoryGroups,
                      hiddenCategoryGroupIds,
                      hiddenCategoryIds,
                      "weekly",
                    ),
                  );
                }
              }}
            >
              Weekly Goals
            </Button>
            <Button
              size="sm"
              disabled={!effectiveCategoryGroups}
              onClick={() => {
                if (effectiveCategoryGroups) {
                  setAmounts(
                    goalPeriodSeededAmounts(
                      effectiveCategoryGroups,
                      hiddenCategoryGroupIds,
                      hiddenCategoryIds,
                      "biweekly",
                    ),
                  );
                }
              }}
            >
              Bi-Weekly Goals
            </Button>
            <Button
              size="sm"
              disabled={!effectiveCategoryGroups}
              onClick={() => {
                if (effectiveCategoryGroups) {
                  setAmounts(
                    goalPeriodSeededAmounts(
                      effectiveCategoryGroups,
                      hiddenCategoryGroupIds,
                      hiddenCategoryIds,
                      "monthly",
                    ),
                  );
                }
              }}
            >
              Monthly Goals
            </Button>
            <Button
              size="sm"
              disabled={!effectiveCategoryGroups}
              onClick={() => {
                if (effectiveCategoryGroups) {
                  setAmounts(
                    remainingGoalSeededAmounts(
                      effectiveCategoryGroups,
                      hiddenCategoryGroupIds,
                      hiddenCategoryIds,
                    ),
                  );
                }
              }}
            >
              Remaining Goal
            </Button>
            <QuickActionsButton
              categoryGroups={effectiveCategoryGroups}
              amounts={amounts}
              onChangeAmount={handleChangeAmount}
              hiddenCategoryIds={hiddenCategoryIds}
              hiddenCategoryGroupIds={hiddenCategoryGroupIds}
              scopeLabel="every shown group"
            />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button size="sm" onClick={() => setAmounts({})}>
              Reset
            </Button>
            <Button
              size="sm"
              disabled={!validation?.success || apply.isPending || remaining < 0}
              onClick={() => setConfirmOpen(true)}
            >
              Distribute
            </Button>
          </div>
        </div>
      </div>

      {!categories.data && (
        <p className="text-muted-foreground text-sm">
          No cached categories yet — use the settings menu (top right) to
          refresh from YNAB before splitting this paycheck.
        </p>
      )}

      <Dialog open={confirmOpen} onOpenChange={(open) => { if (!open) setConfirmOpen(false); }}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Confirm Distribution?</DialogTitle>
            <DialogDescription>
              {localTesting.data?.localTestingEnabled
                ? "Local Testing is on — this logs the split locally and applies it to the local-only category overlay; nothing is written to real YNAB."
                : "This assigns the amounts below directly in your real YNAB budget."}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[40rem] overflow-y-auto rounded-md border">
            {!submission || submission.splits.length === 0 ? (
              <p className="text-muted-foreground p-4 text-sm">No categories assigned yet.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-muted-foreground border-b text-left text-xs font-medium tracking-wide uppercase">
                    <th className="px-3 py-1.5">Category</th>
                    <th className="px-3 py-1.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {submission.splits.map((split) => (
                    <tr key={split.ynabCategoryId} className="border-b last:border-0">
                      <td className="px-3 py-1.5">{split.categoryNameSnapshot}</td>
                      <td className="px-3 py-1.5 text-right font-medium tabular-nums">
                        {formatMilliunits(split.amountMilliunits)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t font-semibold">
                    <td className="px-3 py-1.5">Total</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {formatMilliunits(submission.totalAmountMilliunits)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!validation?.success || apply.isPending}
              onClick={() => {
                if (validation?.success) apply.mutate(validation.data);
              }}
            >
              {apply.isPending ? "Distributing…" : "Confirm & Distribute"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CategorySplitGrid
        categoryGroups={effectiveCategoryGroups}
        amounts={amounts}
        onChangeAmount={handleChangeAmount}
        hiddenCategoryIds={hiddenCategoryIds}
        onToggleCategoryHidden={(categoryId) =>
          setHiddenCategoryIds((prev) => toggleSetMember(prev, categoryId))
        }
        hiddenCategoryGroupIds={hiddenCategoryGroupIds}
        onToggleCategoryGroupHidden={(categoryGroupId) =>
          setHiddenCategoryGroupIds((prev) => toggleSetMember(prev, categoryGroupId))
        }
      />
    </div>
  );
}
