"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { Button } from "@coinsorter/ui/button";

import { useTRPC } from "~/trpc/react";
import { PP_COLORS } from "../_lib/colors";
import { formatMilliunits } from "../_lib/format";
import { input, label as labelClass } from "../_lib/styles";
import type { BoardCategory, PurchasingPowerFilterKey } from "../_lib/types";
import { CapsuleBadge } from "./capsule-badge";
import { ColorSwatchPicker } from "./color-swatch-picker";
import { DragHandle } from "../../_components/drag-handle";
import { ItemsPanel } from "./items-panel";
import type { SharedFundOption } from "./item-form";

export function CategoryRow({
  category,
  groups,
  editMode,
  collapsed,
  onToggleCollapse,
  activeFilter,
  onFilterClick,
  addingItem,
  onStartAddItem,
  onCloseAddItem,
  sharedFundOptions,
  dragRef,
  dragHandlers,
  isDragging,
  showDragHandle,
}: {
  category: BoardCategory;
  groups: { id: string; name: string }[];
  editMode: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeFilter: PurchasingPowerFilterKey | undefined;
  onFilterClick: (category: BoardCategory, key: PurchasingPowerFilterKey) => void;
  addingItem: boolean;
  onStartAddItem: () => void;
  onCloseAddItem: () => void;
  sharedFundOptions: SharedFundOption[];
  dragRef: (el: HTMLElement | null) => void;
  dragHandlers: React.HTMLAttributes<HTMLElement>;
  isDragging: boolean;
  showDragHandle: boolean;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const [groupId, setGroupId] = useState(category.groupId ?? "");
  const [colorIndex, setColorIndex] = useState<number | null>(category.colorIndex);
  const [oneItem, setOneItem] = useState(category.oneItem);
  const [bundle, setBundle] = useState(category.bundle);

  const invalidateBoard = () => queryClient.invalidateQueries(trpc.fundExchange.board.get.queryFilter());
  const updateCategory = useMutation(trpc.fundExchange.categories.update.mutationOptions({ onSuccess: invalidateBoard }));
  const deleteCategory = useMutation(trpc.fundExchange.categories.delete.mutationOptions({ onSuccess: invalidateBoard }));
  const purchaseCategory = useMutation(trpc.fundExchange.categories.purchased.mutationOptions({ onSuccess: invalidateBoard }));

  const power = category.purchasingPower;
  const includedIds = activeFilter ? power[activeFilter].includedIds : null;

  if (isEditing) {
    return (
      <form
        className="bg-primary/5 border-t p-5"
        onSubmit={(e) => {
          e.preventDefault();
          updateCategory.mutate(
            { id: category.id, name, groupId: groupId || null, colorIndex, oneItem, bundle },
            { onSuccess: () => setIsEditing(false) },
          );
        }}
      >
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} required className={input} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>Group</span>
            <select value={groupId} onChange={(e) => setGroupId(e.target.value)} className={input}>
              <option value="">(None)</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 sm:col-span-2">
            <span className={labelClass}>Color (Blank = Inherit Group)</span>
            <ColorSwatchPicker defaultValue={category.colorIndex} autoLabel="Inherit" onChange={setColorIndex} />
          </label>
          <label className={`flex items-center gap-2 sm:col-span-2 ${bundle ? "cursor-not-allowed opacity-40" : "cursor-pointer"}`}>
            <input
              type="checkbox"
              checked={oneItem}
              disabled={bundle}
              onChange={(e) => setOneItem(e.target.checked)}
              className="h-4 w-4 cursor-pointer disabled:cursor-not-allowed"
            />
            <span className="text-sm font-medium">One Item</span>
            <span className="text-muted-foreground text-xs">— Items Are Alternatives; Only One Is Bought</span>
          </label>
          <label className={`flex items-center gap-2 sm:col-span-2 ${oneItem ? "cursor-not-allowed opacity-40" : "cursor-pointer"}`}>
            <input
              type="checkbox"
              checked={bundle}
              disabled={oneItem}
              onChange={(e) => setBundle(e.target.checked)}
              className="h-4 w-4 cursor-pointer disabled:cursor-not-allowed"
            />
            <span className="text-sm font-medium">Bundle</span>
            <span className="text-muted-foreground text-xs">— Items Are Bought Together; All Or None</span>
          </label>
        </div>
        <div className="mt-5 flex gap-3 border-t pt-4">
          <Button type="submit" disabled={updateCategory.isPending}>
            {updateCategory.isPending ? "Saving…" : "Save"}
          </Button>
          <Button type="button" onClick={() => setIsEditing(false)}>
            Cancel
          </Button>
        </div>
      </form>
    );
  }

  return (
    // Drag handlers live on the header strip below, not on this whole row:
    // pointer events bubble, so handlers here would also fire for presses on
    // the item list inside it (and a press on this row's handle would reach
    // the enclosing group's handlers too).
    <div id={`exchange-category-${category.id}`} ref={dragRef} className={`scroll-mt-24 border-t ${isDragging ? "bg-background shadow-inner" : ""}`}>
      <div
        {...dragHandlers}
        className="grid grid-cols-[1fr_auto] items-start gap-4 px-5 py-4"
        style={{ touchAction: editMode ? "none" : undefined }}
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={!collapsed}
          className="hover:bg-muted -m-1 flex min-w-0 cursor-pointer flex-col items-start gap-0.5 rounded p-1 text-left transition-colors active:opacity-70"
        >
          <span className="flex items-baseline gap-2">
            <span aria-hidden className="text-muted-foreground text-xs">{collapsed ? "▸" : "▾"}</span>
            <span className="truncate font-medium">{category.name}</span>
            <span className="text-muted-foreground shrink-0 text-xs">
              {category.itemCount} item{category.itemCount === 1 ? "" : "s"}
            </span>
            {category.oneItem && (
              <span
                className="shrink-0 rounded border px-1 text-[10px] font-semibold tracking-wide text-cyan-600 uppercase"
                title="One Item — only one of these items is considered purchasable"
              >
                One Item
              </span>
            )}
            {category.bundle && (
              <span
                className="shrink-0 rounded border px-1 text-[10px] font-semibold tracking-wide text-violet-600 uppercase"
                title="Bundle — these items are bought together, all or none"
              >
                Bundle
              </span>
            )}
            {category.dedicatedTotal > 0 && (
              <span className="shrink-0 text-xs font-semibold text-green-600">
                {formatMilliunits(category.dedicatedTotal)} Allocated
              </span>
            )}
          </span>
          <span className="text-muted-foreground truncate pl-6 text-xs">
            {formatMilliunits(category.nonDedicated)} Shared Pool · {formatMilliunits(category.itemsTotal)} Items Total
          </span>
        </button>

        <div className="flex flex-wrap items-center justify-end gap-3">
          <div className="flex gap-2">
            <CapsuleBadge
              color={PP_COLORS.mostExpensive}
              count={power.mostExpensive.count}
              onClick={() => onFilterClick(category, "mostExpensive")}
              active={activeFilter === "mostExpensive" && power.mostExpensive.count > 0}
            />
            <CapsuleBadge
              color={PP_COLORS.maxItems}
              count={power.maxItems.count}
              onClick={() => onFilterClick(category, "maxItems")}
              active={activeFilter === "maxItems" && power.maxItems.count > 0}
            />
            <CapsuleBadge
              color={PP_COLORS.priority}
              count={power.priority.count}
              onClick={() => onFilterClick(category, "priority")}
              active={activeFilter === "priority" && power.priority.count > 0}
            />
          </div>
          <Button size="sm" className="shrink-0" onClick={onStartAddItem}>
            + Add Item
          </Button>
          {/* Always visible (not just in edit mode), same as each item's own Purchased button. */}
          <Button
            size="sm"
            variant="outline"
            className="shrink-0"
            disabled={purchaseCategory.isPending}
            onClick={() => {
              if (
                confirm(
                  `Mark "${category.name}" as purchased? The category and all its items will be removed from the list and any funds allocated to them will be cleared. This can't be undone.`,
                )
              ) {
                purchaseCategory.mutate({ id: category.id });
              }
            }}
          >
            Purchased
          </Button>
          {editMode && (
            <div className="flex shrink-0 gap-2">
              <Button size="sm" onClick={() => setIsEditing(true)}>
                Edit
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => {
                  if (confirm(`Delete "${category.name}" and all its items? This can't be undone.`)) {
                    deleteCategory.mutate({ id: category.id });
                  }
                }}
              >
                Delete
              </Button>
            </div>
          )}
          {(editMode || showDragHandle) && <DragHandle active />}
        </div>
      </div>
      {!collapsed && (
        <ItemsPanel
          category={category}
          editMode={editMode}
          includedIds={includedIds}
          sharedFundOptions={sharedFundOptions}
          isAdding={addingItem}
          onCloseAdd={onCloseAddItem}
        />
      )}
    </div>
  );
}
