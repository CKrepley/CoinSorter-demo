"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Button } from "@coinsorter/ui/button";

import { useTRPC } from "~/trpc/react";
import { useReorderableList } from "../../_hooks/use-reorderable-list";
import { PP_COLORS } from "../_lib/colors";
import { formatMilliunits } from "../_lib/format";
import { card, sectionHeading } from "../_lib/styles";
import type { BoardCategory, BoardItem } from "../_lib/types";
import { DragHandle } from "../../_components/drag-handle";
import { ItemForm } from "./item-form";
import type { ItemFormValues, SharedFundOption } from "./item-form";
import { ItemImage } from "./item-image";
import { ItemViewModal } from "./item-view-modal";

type SortMetric = "mostExpensive" | "maxItems" | "priority";
type SortDirection = "asc" | "desc";

const SORT_METRICS: { key: SortMetric; icon: string; label: string; normalDir: SortDirection }[] = [
  { key: "mostExpensive", icon: "$", label: "Price", normalDir: "desc" },
  { key: "maxItems", icon: "#", label: "Quantity", normalDir: "asc" },
  { key: "priority", icon: "★", label: "Priority", normalDir: "asc" },
];

function sortItems(items: BoardItem[], sortBy: SortMetric, sortDir: SortDirection): BoardItem[] {
  const sorted = [...items];
  if (sortBy === "priority") {
    sorted.sort((a, b) => a.priorityRank - b.priorityRank);
  } else {
    sorted.sort((a, b) => (a.priceMilliunits ?? Number.MAX_VALUE) - (b.priceMilliunits ?? Number.MAX_VALUE));
  }
  return sortDir === "desc" ? sorted.reverse() : sorted;
}

export function ItemsPanel({
  category,
  editMode,
  includedIds,
  sharedFundOptions,
  isAdding,
  onCloseAdd,
}: {
  category: BoardCategory;
  editMode: boolean;
  includedIds: string[] | null;
  sharedFundOptions: SharedFundOption[];
  isAdding: boolean;
  onCloseAdd: () => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const items = category.items;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewingItem, setViewingItem] = useState<BoardItem | null>(null);
  const [sortBy, setSortBy] = useState<SortMetric>("priority");
  const [sortDir, setSortDir] = useState<SortDirection>("asc");

  const invalidateBoard = () => queryClient.invalidateQueries(trpc.fundExchange.board.get.queryFilter());

  // Every category an item could be moved into — shares the page's own cached
  // board query, so this adds no extra fetch. Items change category, never
  // group directly; a category in another group just carries its group with it.
  const board = useQuery(trpc.fundExchange.board.get.queryOptions());
  const categoryChoices = useMemo(
    () => [
      ...(board.data?.groups ?? []).flatMap((g) =>
        g.categories.map((c) => ({ id: c.id, groupId: c.groupId, label: `${g.name} › ${c.name}` })),
      ),
      ...(board.data?.ungroupedCategories ?? []).map((c) => ({ id: c.id, groupId: null, label: c.name })),
    ],
    [board.data],
  );

  const createItem = useMutation(trpc.fundExchange.items.create.mutationOptions({ onSuccess: invalidateBoard }));
  const updateItem = useMutation(trpc.fundExchange.items.update.mutationOptions({ onSuccess: invalidateBoard }));
  const deleteItem = useMutation(trpc.fundExchange.items.delete.mutationOptions({ onSuccess: invalidateBoard }));
  const purchaseItem = useMutation(trpc.fundExchange.items.purchased.mutationOptions({ onSuccess: invalidateBoard }));
  const reorderItems = useMutation(trpc.fundExchange.items.reorder.mutationOptions({ onSuccess: invalidateBoard }));
  const moveItem = useMutation(trpc.fundExchange.items.move.mutationOptions({ onSuccess: invalidateBoard }));
  const setSelected = useMutation(
    trpc.fundExchange.items.setSelectedForPurchase.mutationOptions({ onSuccess: invalidateBoard }),
  );
  const setAllSelected = useMutation(
    trpc.fundExchange.items.setAllSelectedForPurchase.mutationOptions({ onSuccess: invalidateBoard }),
  );

  function toggleSort(metric: SortMetric) {
    if (sortBy === metric) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(metric);
      const normalDir = SORT_METRICS.find((m) => m.key === metric)?.normalDir;
      if (normalDir) setSortDir(normalDir);
    }
  }

  const reorder = useReorderableList(items, (item) => item.id, (orderedIds) => reorderItems.mutate({ orderedIds }));
  // Only the untouched "priority, ascending" state is true drag-orderable manual order.
  const manualOrder = sortBy === "priority" && sortDir === "asc";
  const displayItems = useMemo(
    () => (manualOrder ? reorder.order : sortItems(items, sortBy, sortDir)),
    [manualOrder, reorder.order, items, sortBy, sortDir],
  );

  const selectedItems = items.filter((item) => item.selectedForPurchase);
  const selectedTotal = selectedItems.reduce((sum, item) => sum + (item.priceMilliunits ?? 0), 0);
  const allSelected = items.length > 0 && selectedItems.length === items.length;
  const anySelected = selectedItems.length > 0;

  return (
    <div className="flex flex-col gap-3 border-t px-5 py-4">
      {isAdding && (
        <div className={`${card} p-4`}>
          <h3 className={sectionHeading}>New Item</h3>
          <div className="mt-3">
            <ItemForm
              category={category}
              sharedFundOptions={sharedFundOptions}
              submitLabel="Add Item"
              isPending={createItem.isPending}
              onSubmit={(values) => {
                createItem.mutate(
                  { categoryId: category.id, ...toCreateInput(values) },
                  { onSuccess: onCloseAdd },
                );
              }}
              onCancel={onCloseAdd}
            />
          </div>
        </div>
      )}

      {items.length === 0 && <p className="text-muted-foreground text-sm">No items in this category yet.</p>}

      {items.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <label className="text-muted-foreground flex cursor-pointer items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={allSelected}
              ref={(el) => {
                if (el) el.indeterminate = anySelected && !allSelected;
              }}
              onChange={() => setAllSelected.mutate({ categoryId: category.id, selected: !anySelected })}
              className="h-4 w-4 cursor-pointer"
            />
            {anySelected ? "Unselect All" : "Select All"}
          </label>

          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">Sort By</span>
            <div className="flex items-center gap-1.5">
              {SORT_METRICS.map((metric) => {
                const active = sortBy === metric.key;
                const color = PP_COLORS[metric.key];
                return (
                  <button
                    key={metric.key}
                    type="button"
                    onClick={() => toggleSort(metric.key)}
                    title={`${metric.label}${active ? (sortDir === "asc" ? " (ascending)" : " (descending)") : ""}`}
                    aria-label={metric.label}
                    className="relative flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-2 text-sm font-bold transition hover:brightness-110 active:scale-95"
                    style={{ borderColor: color, color, backgroundColor: active ? `${color}1a` : "transparent" }}
                  >
                    {metric.icon}
                    {active && (
                      <span
                        className="absolute -right-1 -bottom-1 flex h-3.5 w-3.5 items-center justify-center rounded-full text-[9px] leading-none text-white"
                        style={{ backgroundColor: color }}
                      >
                        {sortDir === "asc" ? "↑" : "↓"}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {displayItems.map((item, index) => {
        if (editingId === item.id) {
          return (
            <div key={item.id} className={`${card} p-4`}>
              <ItemForm
                initial={{
                  name: item.name,
                  priceMilliunits: item.priceMilliunits,
                  productUrl: item.productUrl,
                  imageUrl: item.imageUrl,
                  notes: item.notes,
                  dedicatedFundSplits: item.dedicatedFundSplits,
                }}
                category={category}
                categoryChoices={categoryChoices}
                sharedFundOptions={sharedFundOptions}
                submitLabel="Save"
                isPending={updateItem.isPending}
                onSubmit={(values) => {
                  updateItem.mutate(
                    { id: item.id, categoryId: values.categoryId ?? item.categoryId, ...toCreateInput(values) },
                    { onSuccess: () => setEditingId(null) },
                  );
                }}
                onCancel={() => setEditingId(null)}
              />
            </div>
          );
        }

        const dimmed = includedIds != null && !includedIds.includes(item.id);
        const price = item.priceMilliunits;
        const draw = price != null && price > 0 ? item.fundDraw : null;
        const dedicatedAmount = draw?.dedicated ?? null;
        const sharedAmount = draw?.shared ?? null;
        const isFullyFunded =
          price != null && dedicatedAmount != null && sharedAmount != null && dedicatedAmount + sharedAmount >= price;
        const canDrag = manualOrder && editMode;
        const isDragging = canDrag && reorder.draggingId === item.id;

        return (
          <div
            key={item.id}
            id={`exchange-item-${item.id}`}
            ref={canDrag ? reorder.registerRow(item.id) : undefined}
            {...(canDrag ? reorder.rowHandlers(item.id) : {})}
            className={`${card} scroll-mt-24 flex items-center gap-4 p-3 transition-opacity ${dimmed ? "opacity-35" : ""} ${
              isDragging ? "ring-ring ring-2 shadow-lg" : ""
            }`}
            style={{ touchAction: canDrag ? "none" : undefined }}
          >
            <input
              type="checkbox"
              checked={item.selectedForPurchase}
              onChange={() => setSelected.mutate({ id: item.id, selected: !item.selectedForPurchase })}
              className="h-4 w-4 shrink-0 cursor-pointer"
              aria-label="Add To Purchase List"
            />

            {editMode && manualOrder && (
              <div className="flex shrink-0 flex-col gap-1">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => moveItem.mutate({ id: item.id, categoryId: category.id, direction: -1 })}
                  className="text-muted-foreground hover:bg-muted hover:text-foreground flex h-5 w-5 cursor-pointer items-center justify-center rounded transition active:scale-90 disabled:cursor-not-allowed disabled:opacity-25"
                  aria-label="Move Up"
                >
                  ▲
                </button>
                <button
                  type="button"
                  disabled={index === items.length - 1}
                  onClick={() => moveItem.mutate({ id: item.id, categoryId: category.id, direction: 1 })}
                  className="text-muted-foreground hover:bg-muted hover:text-foreground flex h-5 w-5 cursor-pointer items-center justify-center rounded transition active:scale-90 disabled:cursor-not-allowed disabled:opacity-25"
                  aria-label="Move Down"
                >
                  ▼
                </button>
              </div>
            )}

            <div
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-4"
              onClick={() => {
                if (reorder.consumeJustDragged()) return;
                setViewingItem(item);
              }}
            >
              <div className="relative shrink-0">
                <ItemImage src={item.imageUrl} alt={item.name} />
                {isFullyFunded && (
                  <span
                    className="ring-background absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-green-600 text-white shadow-[0_0_8px_rgba(56,142,60,0.8)] ring-2"
                    title="Fully Funded — Allocated + Shared Covers The Full Price"
                  >
                    <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M4 10.5l3.5 3.5L16 5.5" />
                    </svg>
                    <span className="sr-only">Fully Funded</span>
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span
                    className="text-muted-foreground shrink-0 text-xs font-semibold"
                    title="Overall priority position"
                  >
                    #{item.priorityPosition}
                  </span>
                  <span className="truncate font-medium">{item.name}</span>
                  {(item.dedicatedFundsMilliunits ?? 0) > 0 && (
                    <span className="shrink-0 text-xs font-semibold text-green-600">
                      {formatMilliunits(item.dedicatedFundsMilliunits ?? 0)} Allocated
                    </span>
                  )}
                </span>
                {item.notes && <p className="text-muted-foreground truncate text-sm">{item.notes}</p>}
              </div>

              {price != null && dedicatedAmount != null && sharedAmount != null && (
                <div className="flex w-36 shrink-0 flex-col gap-1">
                  <span className="flex items-center justify-center gap-0.5 whitespace-nowrap text-[11px] font-semibold">
                    <span className="text-green-600">{formatMilliunits(dedicatedAmount)}</span>
                    <span className="text-muted-foreground">+</span>
                    <span className="text-foreground">{formatMilliunits(sharedAmount)}</span>
                  </span>
                  <div className="border-input bg-muted flex h-1.5 w-full overflow-hidden rounded-full border">
                    <div className="h-full" style={{ width: `${(dedicatedAmount / price) * 100}%`, backgroundColor: PP_COLORS.maxItems }} />
                    <div className="h-full bg-white" style={{ width: `${(sharedAmount / price) * 100}%` }} />
                  </div>
                </div>
              )}

              <div className="shrink-0 text-right font-semibold">
                {item.priceMilliunits != null ? formatMilliunits(item.priceMilliunits) : null}
              </div>
            </div>

            {/* Always visible (not just in edit mode): buying something is a normal workflow, not an edit. */}
            <Button
              size="sm"
              variant="outline"
              className="shrink-0"
              disabled={purchaseItem.isPending}
              onClick={() => {
                if (
                  confirm(
                    `Mark "${item.name}" as purchased? It will be removed from the list and any funds allocated to it will be cleared. This can't be undone.`,
                  )
                ) {
                  purchaseItem.mutate({ id: item.id });
                }
              }}
            >
              Purchased
            </Button>

            {editMode && (
              <div className="flex shrink-0 gap-3">
                <Button size="sm" onClick={() => setEditingId(item.id)}>
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => {
                    if (confirm(`Delete "${item.name}"? This can't be undone.`)) {
                      deleteItem.mutate({ id: item.id });
                    }
                  }}
                >
                  Delete
                </Button>
              </div>
            )}

            {manualOrder && (editMode || reorder.isReordering) && <DragHandle active />}
          </div>
        );
      })}

      {items.length > 0 && (
        <div className="flex items-center justify-between border-t px-1 pt-3 text-sm">
          <span className="text-muted-foreground">{selectedItems.length} selected</span>
          <span className="font-semibold">{formatMilliunits(selectedTotal)}</span>
        </div>
      )}

      <ItemViewModal
        item={viewingItem}
        editMode={editMode}
        onClose={() => setViewingItem(null)}
        onEdit={() => {
          if (viewingItem) setEditingId(viewingItem.id);
          setViewingItem(null);
        }}
      />
    </div>
  );
}

function toCreateInput(values: ItemFormValues) {
  return {
    name: values.name,
    priceMilliunits: values.priceMilliunits,
    productUrl: values.productUrl,
    imageUrl: values.imageUrl,
    notes: values.notes,
    dedicatedFundSplits: values.dedicatedFundSplits ?? undefined,
  };
}
