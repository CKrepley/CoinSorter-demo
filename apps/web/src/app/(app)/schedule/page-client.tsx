"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Skeleton } from "@coinsorter/ui/skeleton";

import type { Category } from "../_components/goal-category-table";
import { useTRPC } from "~/trpc/react";
import { useCategoryCache } from "../_components/category-cache";
import {
  CategoryTotalsSummary,
  GoalCategoryTable,
  useBudgetAdaptationLayer,
  withComputedFundsGoals,
} from "../_components/goal-category-table";

// Combines what used to be four separate pages (Bills, Subscriptions [a
// section of the Bills page], Provisions, Reserves) into one page, each as
// its own separate table — not merged data, just co-located.
const SECTIONS: { title: string; groupName: string }[] = [
  { title: "Credit Cards", groupName: "Credit Card Payments" },
  { title: "Bills", groupName: "Bills" },
  { title: "Subscriptions", groupName: "Subscriptions" },
  { title: "Provisions", groupName: "Provisions" },
  { title: "Reserves", groupName: "Reserves" },
  { title: "Funds", groupName: "Funds" },
];

const ALL_TAB = "all";

/** One tab in the "All" / per-section switcher — a filled rounded rectangle
 * when active, plain when not. Same `rounded-md` corner radius as the
 * shared `Button` component elsewhere on the site, not a pill. */
function TabButton({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`rounded-md px-3 py-1 text-sm font-medium transition-colors ${
        active
          ? "bg-primary text-primary-foreground"
          : "bg-muted hover:bg-accent"
      }`}
    >
      {label}
    </button>
  );
}

export default function SchedulePage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { categories } = useCategoryCache();
  const fundsSpendingWires = useQuery(trpc.reservoir.wires.list.queryOptions());
  const budgetAdaptation = useBudgetAdaptationLayer();
  const [activeTab, setActiveTab] = useState<string>(ALL_TAB);

  // Per-category (never per-group) hide/unhide, Edit Mode only — see
  // `GoalCategoryTable`'s own doc comment. Purely a CoinSorter-local display
  // filter; never touches YNAB's own category `hidden` flag.
  const hiddenCategoriesQuery = useQuery(
    trpc.schedule.hiddenCategories.list.queryOptions(),
  );
  const hiddenIds = useMemo(
    () => new Set((hiddenCategoriesQuery.data ?? []).map((h) => h.categoryId)),
    [hiddenCategoriesQuery.data],
  );
  const invalidateHidden = () =>
    queryClient.invalidateQueries(
      trpc.schedule.hiddenCategories.list.queryFilter(),
    );
  const hideCategory = useMutation(
    trpc.schedule.hiddenCategories.hide.mutationOptions({
      onSuccess: invalidateHidden,
    }),
  );
  const unhideCategory = useMutation(
    trpc.schedule.hiddenCategories.unhide.mutationOptions({
      onSuccess: invalidateHidden,
    }),
  );

  // The "Funds" group's Target/Weekly/Monthly/Yearly figures below come from
  // this instead of each Funds category's own real YNAB goal — see
  // `withComputedFundsGoals`'s doc comment (same temporary, read-only
  // adaptation layer as the Budget page's wiring diagram and the Distribute/
  // Template modals' goal quick-fill buttons).
  const effectiveGroups = categories.data
    ? withComputedFundsGoals(
        categories.data.categoryGroups,
        fundsSpendingWires.data,
        {
          overrideMonthlyById: budgetAdaptation.overrideMonthlyById,
          scalar: budgetAdaptation.scalar,
        },
      )
    : undefined;

  const sections = SECTIONS.map(({ title, groupName }) => {
    const groupCategories = (
      effectiveGroups?.find((g) => !g.hidden && g.name === groupName)
        ?.categories ?? []
    ).filter((c) => !c.hidden);
    return {
      title,
      groupName,
      groupCategories,
      hiddenCategories: groupCategories.filter((c) => hiddenIds.has(c.id)),
      visibleCategories: groupCategories.filter((c) => !hiddenIds.has(c.id)),
    };
  });

  // A group counts as "found" even if the user has hidden every one of its
  // categories — only a group missing from YNAB entirely (or truly empty)
  // should read as "not found."
  const anyFound = sections.some((s) => s.groupCategories.length > 0);
  const sectionsToShow =
    activeTab === ALL_TAB
      ? sections
      : sections.filter((s) => s.groupName === activeTab);

  return (
    <main className="container mx-auto flex max-w-[1500px] flex-col gap-8 px-4 py-12">
      {categories.isLoading ? (
        <div className="flex flex-col gap-6">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : !categories.data ? (
        <p className="text-muted-foreground text-sm">
          No cached data yet — use the settings menu (top right) to refresh from
          YNAB.
        </p>
      ) : !anyFound ? (
        <p className="text-muted-foreground text-sm">
          None of the Credit Card Payments, Bills, Subscriptions, Provisions,
          Reserves, or Funds category groups were found in the cached YNAB data.
        </p>
      ) : (
        <div className="animate-in fade-in-0 flex flex-col gap-8 duration-300">
          <div
            role="tablist"
            className="flex flex-wrap justify-center gap-2 border-b pb-4 text-sm"
          >
            <TabButton
              label="All"
              active={activeTab === ALL_TAB}
              onClick={() => setActiveTab(ALL_TAB)}
            />
            {sections
              .filter((s) => s.groupCategories.length > 0)
              .map(({ title, groupName }) => (
                <TabButton
                  key={groupName}
                  label={title}
                  active={activeTab === groupName}
                  onClick={() => setActiveTab(groupName)}
                />
              ))}
          </div>

          {activeTab === ALL_TAB && (
            <CategoryTotalsSummary
              categories={sections.flatMap((s) => s.visibleCategories)}
            />
          )}

          {sectionsToShow.map(
            ({
              title,
              groupName,
              groupCategories,
              hiddenCategories,
              visibleCategories,
            }) => (
              <section
                key={groupName}
                id={groupName}
                className="flex scroll-mt-20 flex-col gap-3"
              >
                <h2 className="text-xl font-semibold">{title}</h2>
                {groupCategories.length === 0 ? (
                  <p className="text-muted-foreground text-sm">
                    No "{groupName}" category group found in the cached YNAB
                    data.
                  </p>
                ) : (
                  <GoalCategoryTable
                    categories={visibleCategories}
                    hiddenCategories={hiddenCategories}
                    onHideCategory={(category: Category) =>
                      hideCategory.mutate({
                        categoryId: category.id,
                        categoryGroupId: category.categoryGroupId,
                        categoryNameSnapshot: category.name,
                      })
                    }
                    onUnhideCategory={(category: Category) =>
                      unhideCategory.mutate({ categoryId: category.id })
                    }
                  />
                )}
              </section>
            ),
          )}
        </div>
      )}
    </main>
  );
}
