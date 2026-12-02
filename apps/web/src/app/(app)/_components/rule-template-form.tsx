"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { RouterOutputs } from "@coinsorter/api";
import { Button } from "@coinsorter/ui/button";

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

/**
 * A rule's reusable starting-point split — the same category grid as
 * `DistributeForm`, but saved against the rule (`paycheck.rules.setTemplate`)
 * instead of applied against a specific match. `DistributeForm` reads this
 * back to pre-fill a new match's amounts; it never auto-applies on its own.
 */
export function RuleTemplateForm({ rule }: { rule: PaycheckRule }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { categories } = useCategoryCache();
  // The Weekly/Bi-Weekly/Monthly/Remaining Goal buttons below seed a Funds
  // category from this instead of its own real YNAB goal — see
  // `withComputedFundsGoals`'s doc comment.
  const fundsSpendingWires = useQuery(trpc.reservoir.wires.list.queryOptions());
  const budgetAdaptation = useBudgetAdaptationLayer();

  const [amounts, setAmounts] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const split of rule.templateSplits) {
      initial[split.categoryId] = (split.amountMilliunits / 1000).toFixed(2);
    }
    return initial;
  });
  const [hiddenCategoryIds, setHiddenCategoryIds] = useState<Set<string>>(
    () => new Set(rule.hiddenCategoryIds),
  );
  const handleChangeAmount = (categoryId: string, value: string) =>
    setAmounts((prev) => ({ ...prev, [categoryId]: value }));
  const [hiddenCategoryGroupIds, setHiddenCategoryGroupIds] = useState<Set<string>>(
    () => new Set(rule.hiddenCategoryGroupIds),
  );

  const setTemplate = useMutation(
    trpc.paycheck.rules.setTemplate.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(trpc.paycheck.rules.list.queryFilter()),
    }),
  );

  // Funds categories get their computed goal (see `withComputedFundsGoals`)
  // instead of their own real one — feeds the goal quick-fill buttons below
  // *and* `CategorySplitGrid`'s own per-category goal display, so a Funds
  // category shows the same goal line every other category with a real goal
  // already shows. A hidden category's (or hidden group's) amount counts as
  // 0 everywhere below — see `effectiveAmounts` — for the Total stat and the
  // splits actually saved, same as `CategorySplitGrid`'s own totals already
  // do internally.
  const effectiveCategoryGroups = categories.data
    ? withComputedFundsGoals(categories.data.categoryGroups, fundsSpendingWires.data, {
        overrideMonthlyById: budgetAdaptation.overrideMonthlyById,
        scalar: budgetAdaptation.scalar,
      })
    : undefined;
  const effectiveAmts = effectiveAmounts(
    effectiveCategoryGroups,
    amounts,
    hiddenCategoryIds,
    hiddenCategoryGroupIds,
  );

  const totalMilliunits = Object.values(effectiveAmts).reduce(
    (sum, v) => sum + dollarsToMilliunits(v),
    0,
  );

  const handleSave = () => {
    const splits = Object.entries(effectiveAmts)
      .map(([categoryId, dollars]) => {
        const amountMilliunits = dollarsToMilliunits(dollars);
        const cat = categories.data?.categoryGroups
          .flatMap((g) => g.categories)
          .find((c) => c.id === categoryId);
        return {
          categoryId,
          categoryGroupId: cat?.categoryGroupId ?? "",
          categoryNameSnapshot: cat?.name ?? "",
          amountMilliunits,
        };
      })
      .filter((s) => s.amountMilliunits !== 0 && s.categoryGroupId !== "");
    setTemplate.mutate({
      id: rule.id,
      splits,
      hiddenCategoryGroupIds: Array.from(hiddenCategoryGroupIds),
      hiddenCategoryIds: Array.from(hiddenCategoryIds),
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              Total
            </span>
            <span className="text-lg font-semibold tabular-nums">
              {formatMilliunits(totalMilliunits)}
            </span>
          </div>
          {setTemplate.isSuccess && (
            <span className="text-muted-foreground text-sm">Saved.</span>
          )}
          {setTemplate.error && (
            <span className="text-destructive text-sm">{setTemplate.error.message}</span>
          )}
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
            <Button size="sm" onClick={handleSave} disabled={setTemplate.isPending}>
              {setTemplate.isPending ? "Saving…" : "Save Template"}
            </Button>
          </div>
        </div>
      </div>

      {!categories.data ? (
        <p className="text-muted-foreground text-sm">
          No cached categories yet — use the settings menu (top right) to
          refresh from YNAB.
        </p>
      ) : (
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
      )}
    </div>
  );
}
