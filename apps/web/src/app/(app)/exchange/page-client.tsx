"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Button } from "@coinsorter/ui/button";
import { Skeleton } from "@coinsorter/ui/skeleton";

import type {
  BoardCategory,
  BoardData,
  PurchasingPowerFilterKey,
} from "./_lib/types";
import { useTRPC } from "~/trpc/react";
import { useEditMode } from "../_components/edit-mode-context";
import { useReorderableList } from "../_hooks/use-reorderable-list";
import { AddGroupForm } from "./_components/add-group-form";
import { CapsuleBadge } from "./_components/capsule-badge";
import { GroupSection, UngroupedSection } from "./_components/group-section";
import { PriorityModeTable } from "./_components/priority-mode-table";
import { SharedFundsPanel } from "./_components/shared-funds-panel";
import { StatChip } from "./_components/stat-chip";
import { PP_COLORS } from "./_lib/colors";
import { formatMilliunits } from "./_lib/format";
import { card, sectionHeading } from "./_lib/styles";

const UNGROUPED_KEY = "ungrouped";

// Stable (never-recreated) fallbacks for board.data's arrays while it's
// still loading. `useReorderableList` resets its internal order whenever
// its `items` prop's reference changes; a fresh `[]` literal on every
// render (from `?? []`) is a *new* reference each time, which makes it
// reset every render — an infinite render loop ("Too many re-renders").
const EMPTY_GROUPS: BoardData["groups"] = [];
const EMPTY_CATEGORIES: BoardCategory[] = [];
const EMPTY_SHARED_FUNDS: BoardData["sharedFunds"] = [];

export default function FundExchangePage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const board = useQuery(trpc.fundExchange.board.get.queryOptions());

  const { editMode } = useEditMode();
  const [priorityMode, setPriorityMode] = useState(false);
  const [addingGroup, setAddingGroup] = useState(false);
  const [addingCategoryFor, setAddingCategoryFor] = useState<string | null>(
    null,
  );
  const [addingItemFor, setAddingItemFor] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(
    new Set(),
  );
  const [collapsedCategories, setCollapsedCategories] = useState<Set<string>>(
    new Set(),
  );
  const [categoryFilter, setCategoryFilter] = useState<
    Record<string, PurchasingPowerFilterKey | undefined>
  >({});
  const [groupFilter, setGroupFilter] = useState<
    Record<string, PurchasingPowerFilterKey | undefined>
  >({});
  const [globalFilter, setGlobalFilter] =
    useState<PurchasingPowerFilterKey | null>(null);

  // Default every group/category to collapsed the first time board data
  // loads, rather than everything starting expanded. Only runs once (guarded
  // by the ref) — later refetches (after a mutation) must not stomp on
  // whatever the user has since expanded/collapsed by hand.
  const hasInitializedCollapse = useRef(false);
  useEffect(() => {
    if (hasInitializedCollapse.current || !board.data) return;
    hasInitializedCollapse.current = true;
    const groupKeys = [
      ...board.data.groups.map((g) => g.id),
      ...(board.data.ungroupedCategories.length > 0 ? [UNGROUPED_KEY] : []),
    ];
    const categoryKeys = [
      ...board.data.groups.flatMap((g) => g.categories.map((c) => c.id)),
      ...board.data.ungroupedCategories.map((c) => c.id),
    ];
    setCollapsedGroups(new Set(groupKeys));
    setCollapsedCategories(new Set(categoryKeys));
  }, [board.data]);

  const invalidateBoard = () =>
    queryClient.invalidateQueries(trpc.fundExchange.board.get.queryFilter());
  const reorderGroups = useMutation(
    trpc.fundExchange.groups.reorder.mutationOptions({
      onSuccess: invalidateBoard,
    }),
  );
  const reorderCategories = useMutation(
    trpc.fundExchange.categories.reorder.mutationOptions({
      onSuccess: invalidateBoard,
    }),
  );
  const applyFilterSelection = useMutation(
    trpc.fundExchange.purchaseList.applyFilterSelection.mutationOptions({
      onSuccess: invalidateBoard,
    }),
  );

  const groups = board.data?.groups ?? EMPTY_GROUPS;
  const ungrouped = board.data?.ungroupedCategories ?? EMPTY_CATEGORIES;
  const sharedFunds = board.data?.sharedFunds ?? EMPTY_SHARED_FUNDS;
  const totals = board.data?.totals ?? {
    mostExpensive: 0,
    maxItems: 0,
    priority: 0,
  };
  const groupOptions = groups.map((g) => ({ id: g.id, name: g.name }));
  const sharedFundOptions = sharedFunds.map((f) => ({
    id: f.id,
    name: f.name,
    applyToAll: f.applyToAll,
    categoryIds: f.categoryIds,
    groupIds: f.groupIds,
  }));
  const groupsById = new Map(groups.map((g) => [g.id, { name: g.name }]));
  const allCategories = [...groups.flatMap((g) => g.categories), ...ungrouped];
  const categoriesById = new Map(
    allCategories.map((c) => [c.id, { name: c.name }]),
  );
  const allItems = allCategories.flatMap((c) => c.items);

  const groupsReorder = useReorderableList(
    groups,
    (g) => g.id,
    (orderedIds) => reorderGroups.mutate({ orderedIds }),
  );

  // Declared up here (rather than alongside the other filter-click handlers
  // below) so the URL-filter effect right after it can reference them —
  // referencing a function before its declaration point fails our hooks
  // lint even though the underlying function-declaration hoisting is safe.
  function expandForMatches(
    categories: BoardCategory[],
    key: PurchasingPowerFilterKey,
    groupKeyToExpand?: string,
  ) {
    const matching = categories
      .filter((c) => c.purchasingPower[key].count > 0)
      .map((c) => c.id);
    if (groupKeyToExpand) {
      setCollapsedGroups((prev) => {
        if (!prev.has(groupKeyToExpand)) return prev;
        const next = new Set(prev);
        next.delete(groupKeyToExpand);
        return next;
      });
    }
    setCollapsedCategories((prev) => {
      const next = new Set(prev);
      matching.forEach((id) => next.delete(id));
      return next;
    });
  }

  function applySelectionFor(
    categories: BoardCategory[],
    key: PurchasingPowerFilterKey,
  ) {
    const includedIds: string[] = [];
    const excludedIds: string[] = [];
    for (const category of categories) {
      const included = new Set(category.purchasingPower[key].includedIds);
      for (const item of category.items) {
        (included.has(item.id) ? includedIds : excludedIds).push(item.id);
      }
    }
    applyFilterSelection.mutate({ includedIds, excludedIds });
  }

  function handleGlobalFilterClick(key: PurchasingPowerFilterKey) {
    const turningOn = globalFilter !== key;
    setGlobalFilter(turningOn ? key : null);
    setCategoryFilter((prev) => {
      const next = { ...prev };
      for (const category of allCategories)
        next[category.id] = turningOn ? key : undefined;
      return next;
    });
    if (turningOn) {
      for (const group of groups) {
        expandForMatches(group.categories, key, group.id);
      }
      if (ungrouped.length > 0) expandForMatches(ungrouped, key, UNGROUPED_KEY);
    }
    if (!turningOn) return;
    applySelectionFor(allCategories, key);
  }

  // Lets the home page's "$ Price"/"# Quantity"/"★ Priority" capsules deep-link
  // straight into the matching global filter (?filter=mostExpensive, etc.)
  // instead of just landing here unfiltered. One-time, like the collapse
  // init above.
  const hasAppliedUrlFilter = useRef(false);
  useEffect(() => {
    if (hasAppliedUrlFilter.current || !board.data) return;
    hasAppliedUrlFilter.current = true;
    const url = new URL(window.location.href);
    const filterParam = url.searchParams.get("filter");
    if (
      filterParam === "mostExpensive" ||
      filterParam === "maxItems" ||
      filterParam === "priority"
    ) {
      // One-time seed from a URL param that only just arrived — not a
      // derived value React already has.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      handleGlobalFilterClick(filterParam);
      url.searchParams.delete("filter");
      window.history.replaceState({}, "", url.toString());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.data]);

  if (!board.data) {
    return (
      <main className="container mx-auto max-w-[1500px] px-4 py-12">
        {board.isLoading ? (
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap justify-end gap-8 border-b pb-5">
              <Skeleton className="h-10 w-24" />
              <Skeleton className="h-10 w-24" />
              <Skeleton className="h-10 w-24" />
              <Skeleton className="h-10 w-24" />
            </div>
            <Skeleton className="h-48 w-full" />
            <Skeleton className="h-48 w-full" />
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">
            Couldn't load Exchange data.
          </p>
        )}
      </main>
    );
  }

  function toggleGroupCollapsed(groupKey: string, categoryIds: string[] = []) {
    const collapsing = !collapsedGroups.has(groupKey);
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (collapsing) next.add(groupKey);
      else next.delete(groupKey);
      return next;
    });
    if (collapsing && categoryIds.length > 0) {
      setCollapsedCategories((prev) => {
        const next = new Set(prev);
        categoryIds.forEach((id) => next.add(id));
        return next;
      });
    }
  }

  function toggleCategoryCollapsed(categoryId: string) {
    setCollapsedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(categoryId)) next.delete(categoryId);
      else next.add(categoryId);
      return next;
    });
  }

  function handleCategoryFilterClick(
    category: BoardCategory,
    key: PurchasingPowerFilterKey,
  ) {
    const turningOn = categoryFilter[category.id] !== key;
    setCategoryFilter((prev) => ({
      ...prev,
      [category.id]: turningOn ? key : undefined,
    }));
    if (!turningOn) return;
    applySelectionFor([category], key);
  }

  function handleGroupFilterClick(
    groupKey: string,
    groupCategories: BoardCategory[],
    key: PurchasingPowerFilterKey,
  ) {
    const turningOn = groupFilter[groupKey] !== key;
    setGroupFilter((prev) => ({
      ...prev,
      [groupKey]: turningOn ? key : undefined,
    }));
    setCategoryFilter((prev) => {
      const next = { ...prev };
      for (const category of groupCategories)
        next[category.id] = turningOn ? key : undefined;
      return next;
    });
    if (turningOn) expandForMatches(groupCategories, key, groupKey);
    if (!turningOn) return;
    applySelectionFor(groupCategories, key);
  }

  function handleClearSelected() {
    const selectedIds = allItems
      .filter((item) => item.selectedForPurchase)
      .map((item) => item.id);
    setGlobalFilter(null);
    setGroupFilter({});
    setCategoryFilter({});
    applyFilterSelection.mutate({ includedIds: [], excludedIds: selectedIds });
  }

  // Priority Mode's flat table has no purchasing-power filter chips or
  // per-category "Select All" — the two views' selection states would
  // otherwise silently drift apart, so every toggle (either direction) wipes
  // the purchase-list selection rather than leaving stale picks from one
  // view lingering into the other.
  function handleTogglePriorityMode() {
    setPriorityMode((v) => !v);
    handleClearSelected();
  }

  const allGroupKeys = [
    ...groups.map((g) => g.id),
    ...(ungrouped.length > 0 ? [UNGROUPED_KEY] : []),
  ];
  const allCategoryKeys = allCategories.map((c) => c.id);
  const isAllCollapsed =
    (allGroupKeys.length > 0 || allCategoryKeys.length > 0) &&
    allGroupKeys.every((key) => collapsedGroups.has(key)) &&
    allCategoryKeys.every((key) => collapsedCategories.has(key));

  function toggleCollapseAll() {
    if (isAllCollapsed) {
      setCollapsedGroups(new Set());
      setCollapsedCategories(new Set());
    } else {
      setCollapsedGroups(new Set(allGroupKeys));
      setCollapsedCategories(new Set(allCategoryKeys));
    }
  }

  // Expands the group + category holding an item, then scrolls to it once
  // React has rendered the newly-expanded rows (hence the delayed lookup).
  function jumpTo(groupKey: string, categoryId: string, itemId?: string) {
    setCollapsedGroups((prev) => {
      if (!prev.has(groupKey)) return prev;
      const next = new Set(prev);
      next.delete(groupKey);
      return next;
    });
    setCollapsedCategories((prev) => {
      if (!prev.has(categoryId)) return prev;
      const next = new Set(prev);
      next.delete(categoryId);
      return next;
    });
    setTimeout(() => {
      const el = document.getElementById(
        itemId ? `exchange-item-${itemId}` : `exchange-category-${categoryId}`,
      );
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add("ring-2", "ring-primary");
      setTimeout(() => el.classList.remove("ring-2", "ring-primary"), 1800);
    }, 60);
  }

  function selectedRowsFor(categories: BoardCategory[], groupKey: string) {
    const rows: {
      name: string;
      categoryId: string;
      groupKey: string;
      count: number;
      cost: number;
      lineItems: { id: string; name: string; price: number }[];
    }[] = [];
    for (const category of categories) {
      const selected = category.items.filter(
        (item) => item.selectedForPurchase,
      );
      if (selected.length === 0) continue;
      rows.push({
        name: category.name,
        categoryId: category.id,
        groupKey,
        count: selected.length,
        cost: selected.reduce(
          (sum, item) => sum + (item.priceMilliunits ?? 0),
          0,
        ),
        lineItems: selected.map((item) => ({
          id: item.id,
          name: item.name,
          price: item.priceMilliunits ?? 0,
        })),
      });
    }
    return rows;
  }

  const selectedSections: {
    label: string;
    rows: ReturnType<typeof selectedRowsFor>;
  }[] = [];
  for (const group of groups) {
    const rows = selectedRowsFor(group.categories, group.id);
    if (rows.length > 0) selectedSections.push({ label: group.name, rows });
  }
  const ungroupedSelectedRows = selectedRowsFor(ungrouped, UNGROUPED_KEY);
  if (ungroupedSelectedRows.length > 0)
    selectedSections.push({ label: "Ungrouped", rows: ungroupedSelectedRows });
  const selectedTotal = selectedSections.reduce(
    (sum, s) => sum + s.rows.reduce((rs, r) => rs + r.cost, 0),
    0,
  );
  const hasSelection = selectedSections.length > 0;
  const breakdownColor = globalFilter
    ? PP_COLORS[globalFilter]
    : "var(--primary)";
  const hasAnyTotals =
    totals.mostExpensive > 0 || totals.maxItems > 0 || totals.priority > 0;
  const sharedFundsSum = sharedFunds.reduce(
    (sum, f) => sum + (f.amountMilliunits ?? 0),
    0,
  );
  const totalAllocated = sharedFunds.reduce((sum, f) => sum + f.allocated, 0);
  const totalRemaining = sharedFunds.reduce((sum, f) => sum + f.remaining, 0);
  // Per category, not per item: a "One Item" category counts only its most
  // expensive item (the server's `itemsTotal` already applies that rule).
  const totalItemsValue = allCategories.reduce(
    (sum, category) => sum + category.itemsTotal,
    0,
  );

  return (
    <main className="animate-in fade-in-0 container mx-auto flex max-w-[1500px] flex-col gap-6 px-4 py-12 duration-300">
      <div className="flex flex-wrap items-center justify-end gap-x-8 gap-y-4 border-b pb-5">
        <StatChip
          label="Total"
          value={formatMilliunits(sharedFundsSum)}
          colorClass="text-green-600"
        />
        <StatChip
          label="Allocated"
          value={formatMilliunits(totalAllocated)}
          colorClass="text-amber-600"
        />
        <StatChip
          label="Remaining"
          value={formatMilliunits(totalRemaining)}
          colorClass={
            totalRemaining > 0
              ? "text-green-600"
              : totalRemaining < 0
                ? "text-destructive"
                : "text-foreground"
          }
        />
        <StatChip
          label="Items Value"
          value={formatMilliunits(totalItemsValue)}
          colorClass="text-cyan-600"
        />
      </div>

      <SharedFundsPanel
        sharedFunds={sharedFunds}
        groups={groups.map((g) => ({
          id: g.id,
          name: g.name,
          categories: g.categories.map((c) => ({ id: c.id, name: c.name })),
        }))}
        ungroupedCategories={ungrouped.map((c) => ({ id: c.id, name: c.name }))}
        groupsById={groupsById}
        categoriesById={categoriesById}
        editMode={editMode}
      />

      {(hasAnyTotals || hasSelection) && (
        <div className={`${card} p-5`}>
          {hasAnyTotals && (
            <>
              <div className={sectionHeading}>Totals</div>
              <div className="mt-3 flex gap-3">
                <CapsuleBadge
                  color={PP_COLORS.mostExpensive}
                  count={totals.mostExpensive}
                  icon="$"
                  label="Price"
                  onClick={() => handleGlobalFilterClick("mostExpensive")}
                  active={globalFilter === "mostExpensive"}
                />
                <CapsuleBadge
                  color={PP_COLORS.maxItems}
                  count={totals.maxItems}
                  icon="#"
                  label="Quantity"
                  onClick={() => handleGlobalFilterClick("maxItems")}
                  active={globalFilter === "maxItems"}
                />
                <CapsuleBadge
                  color={PP_COLORS.priority}
                  count={totals.priority}
                  icon="★"
                  label="Priority"
                  onClick={() => handleGlobalFilterClick("priority")}
                  active={globalFilter === "priority"}
                />
              </div>
            </>
          )}
          {hasSelection && (
            <div
              className={`flex flex-col gap-2 ${hasAnyTotals ? "mt-4 border-t pt-4" : ""}`}
            >
              <div className="flex items-center justify-between">
                <span className={sectionHeading}>Selected</span>
                <Button size="sm" onClick={handleClearSelected}>
                  Clear Selected
                </Button>
              </div>
              {selectedSections.map((section) => (
                <div key={section.label} className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                    {section.label}
                  </span>
                  {section.rows.map((row) => (
                    <div key={row.categoryId} className="flex flex-col gap-0.5">
                      <button
                        type="button"
                        onClick={() => jumpTo(row.groupKey, row.categoryId)}
                        className="hover:bg-muted flex cursor-pointer items-center gap-2 rounded pl-1 text-left text-xs"
                      >
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: breakdownColor }}
                        />
                        <span className="text-muted-foreground flex-1 truncate">
                          {row.name} ({row.count})
                        </span>
                        <span className="font-medium">
                          {formatMilliunits(row.cost)}
                        </span>
                      </button>
                      {row.lineItems.map((lineItem) => (
                        <button
                          type="button"
                          key={lineItem.id}
                          onClick={() =>
                            jumpTo(row.groupKey, row.categoryId, lineItem.id)
                          }
                          className="text-muted-foreground hover:bg-muted hover:text-foreground flex cursor-pointer items-center gap-2 rounded pl-6 text-left text-[11px]"
                        >
                          <span className="flex-1 truncate">
                            {lineItem.name}
                          </span>
                          <span>{formatMilliunits(lineItem.price)}</span>
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              ))}
              <div className="mt-1 flex justify-between border-t pt-2 text-sm font-semibold">
                <span>Total</span>
                <span>{formatMilliunits(selectedTotal)}</span>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex items-center justify-end gap-4">
        <Button
          variant={priorityMode ? "default" : "outline"}
          onClick={handleTogglePriorityMode}
        >
          {priorityMode ? "Priority Mode: On" : "Priority Mode"}
        </Button>
        {!priorityMode && (
          <>
            <Button onClick={toggleCollapseAll}>
              {isAllCollapsed ? "Expand All" : "Collapse All"}
            </Button>
            {!addingGroup && (
              <Button onClick={() => setAddingGroup(true)}>+ Add Group</Button>
            )}
          </>
        )}
      </div>

      {priorityMode ? (
        <PriorityModeTable
          groups={groups}
          ungroupedCategories={ungrouped}
          editMode={editMode}
        />
      ) : (
        <>
          {addingGroup && <AddGroupForm onDone={() => setAddingGroup(false)} />}

          {groupsReorder.order.map((group, index) => (
            <GroupSection
              key={group.id}
              group={group}
              index={index}
              groupOptions={groupOptions}
              editMode={editMode}
              collapsed={collapsedGroups.has(group.id)}
              onToggleCollapse={() =>
                toggleGroupCollapsed(
                  group.id,
                  group.categories.map((c) => c.id),
                )
              }
              collapsedCategories={collapsedCategories}
              onToggleCategoryCollapse={toggleCategoryCollapsed}
              categoryFilter={categoryFilter}
              onCategoryFilterClick={handleCategoryFilterClick}
              groupFilter={groupFilter[group.id]}
              onGroupFilterClick={(key) =>
                handleGroupFilterClick(group.id, group.categories, key)
              }
              addingCategory={addingCategoryFor === group.id}
              onStartAddCategory={() => {
                setAddingCategoryFor(group.id);
                setCollapsedGroups((prev) => {
                  if (!prev.has(group.id)) return prev;
                  const next = new Set(prev);
                  next.delete(group.id);
                  return next;
                });
              }}
              onCloseAddCategory={() => setAddingCategoryFor(null)}
              addingItemFor={addingItemFor}
              onStartAddItem={(categoryId) => {
                setAddingItemFor(categoryId);
                setCollapsedCategories((prev) => {
                  if (!prev.has(categoryId)) return prev;
                  const next = new Set(prev);
                  next.delete(categoryId);
                  return next;
                });
              }}
              onCloseAddItem={() => setAddingItemFor(null)}
              sharedFundOptions={sharedFundOptions}
              onReorderCategories={(orderedIds) =>
                reorderCategories.mutate({ orderedIds })
              }
              dragRef={groupsReorder.registerRow(group.id)}
              dragHandlers={editMode ? groupsReorder.rowHandlers(group.id) : {}}
              isDragging={groupsReorder.draggingId === group.id}
              showDragHandle={groupsReorder.isReordering}
            />
          ))}

          <UngroupedSection
            categories={ungrouped}
            groupOptions={groupOptions}
            editMode={editMode}
            collapsed={collapsedGroups.has(UNGROUPED_KEY)}
            onToggleCollapse={() =>
              toggleGroupCollapsed(
                UNGROUPED_KEY,
                ungrouped.map((c) => c.id),
              )
            }
            collapsedCategories={collapsedCategories}
            onToggleCategoryCollapse={toggleCategoryCollapsed}
            categoryFilter={categoryFilter}
            onCategoryFilterClick={handleCategoryFilterClick}
            groupFilter={groupFilter[UNGROUPED_KEY]}
            onGroupFilterClick={(key) =>
              handleGroupFilterClick(UNGROUPED_KEY, ungrouped, key)
            }
            addingCategory={addingCategoryFor === UNGROUPED_KEY}
            onStartAddCategory={() => {
              setAddingCategoryFor(UNGROUPED_KEY);
              setCollapsedGroups((prev) => {
                if (!prev.has(UNGROUPED_KEY)) return prev;
                const next = new Set(prev);
                next.delete(UNGROUPED_KEY);
                return next;
              });
            }}
            onCloseAddCategory={() => setAddingCategoryFor(null)}
            addingItemFor={addingItemFor}
            onStartAddItem={(categoryId) => {
              setAddingItemFor(categoryId);
              setCollapsedCategories((prev) => {
                if (!prev.has(categoryId)) return prev;
                const next = new Set(prev);
                next.delete(categoryId);
                return next;
              });
            }}
            onCloseAddItem={() => setAddingItemFor(null)}
            sharedFundOptions={sharedFundOptions}
            onReorderCategories={(orderedIds) =>
              reorderCategories.mutate({ orderedIds })
            }
          />

          {groups.length === 0 && ungrouped.length === 0 && (
            <p
              className={`${card} text-muted-foreground p-8 text-center text-sm`}
            >
              Add a group to get started.
            </p>
          )}
        </>
      )}
    </main>
  );
}
