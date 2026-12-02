"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { Button } from "@coinsorter/ui/button";

import { useTRPC } from "~/trpc/react";
import { useReorderableList } from "../../_hooks/use-reorderable-list";
import { groupColor, PP_COLORS } from "../_lib/colors";
import { formatMilliunits } from "../_lib/format";
import { card, input, label as labelClass } from "../_lib/styles";
import type { BoardCategory, BoardGroup, PurchasingPowerFilterKey } from "../_lib/types";
import { CapsuleBadge } from "./capsule-badge";
import { CategoryRow } from "./category-row";
import { ColorSwatchPicker } from "./color-swatch-picker";
import { DragHandle } from "../../_components/drag-handle";
import type { SharedFundOption } from "./item-form";

function CategoryAddForm({
  groupId,
  onDone,
}: {
  groupId: string | null;
  onDone: () => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [colorIndex, setColorIndex] = useState<number | null>(null);
  const createCategory = useMutation(
    trpc.fundExchange.categories.create.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries(trpc.fundExchange.board.get.queryFilter());
        onDone();
      },
    }),
  );

  return (
    <form
      className="border-t p-5"
      onSubmit={(e) => {
        e.preventDefault();
        createCategory.mutate({ name, groupId, colorIndex });
      }}
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5">
          <span className={labelClass}>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} required autoFocus className={input} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={labelClass}>Color (Blank = Inherit Group)</span>
          <ColorSwatchPicker autoLabel="Inherit" onChange={setColorIndex} />
        </label>
      </div>
      <div className="mt-5 flex gap-3 border-t pt-4">
        <Button type="submit" disabled={createCategory.isPending}>
          Add Category
        </Button>
        <Button type="button" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

interface CategoryBucketProps {
  categories: BoardCategory[];
  groupOptions: { id: string; name: string }[];
  editMode: boolean;
  collapsedCategories: Set<string>;
  onToggleCategoryCollapse: (id: string) => void;
  activeFilter: Record<string, PurchasingPowerFilterKey | undefined>;
  onCategoryFilterClick: (category: BoardCategory, key: PurchasingPowerFilterKey) => void;
  addingItemFor: string | null;
  onStartAddItem: (categoryId: string) => void;
  onCloseAddItem: () => void;
  sharedFundOptions: SharedFundOption[];
  onReorder: (orderedIds: string[]) => void;
}

function CategoryBucket({
  categories,
  groupOptions,
  editMode,
  collapsedCategories,
  onToggleCategoryCollapse,
  activeFilter,
  onCategoryFilterClick,
  addingItemFor,
  onStartAddItem,
  onCloseAddItem,
  sharedFundOptions,
  onReorder,
}: CategoryBucketProps) {
  const reorder = useReorderableList(categories, (c) => c.id, onReorder);
  return (
    <div className="divide-y">
      {reorder.order.map((category) => (
        <CategoryRow
          key={category.id}
          category={category}
          groups={groupOptions}
          editMode={editMode}
          collapsed={collapsedCategories.has(category.id)}
          onToggleCollapse={() => onToggleCategoryCollapse(category.id)}
          activeFilter={activeFilter[category.id]}
          onFilterClick={onCategoryFilterClick}
          addingItem={addingItemFor === category.id}
          onStartAddItem={() => onStartAddItem(category.id)}
          onCloseAddItem={onCloseAddItem}
          sharedFundOptions={sharedFundOptions}
          dragRef={reorder.registerRow(category.id)}
          dragHandlers={editMode ? reorder.rowHandlers(category.id) : {}}
          isDragging={reorder.draggingId === category.id}
          showDragHandle={reorder.isReordering}
        />
      ))}
    </div>
  );
}

export function GroupSection({
  group,
  index,
  groupOptions,
  editMode,
  collapsed,
  onToggleCollapse,
  collapsedCategories,
  onToggleCategoryCollapse,
  categoryFilter,
  onCategoryFilterClick,
  groupFilter,
  onGroupFilterClick,
  addingCategory,
  onStartAddCategory,
  onCloseAddCategory,
  addingItemFor,
  onStartAddItem,
  onCloseAddItem,
  sharedFundOptions,
  onReorderCategories,
  dragRef,
  dragHandlers,
  isDragging,
  showDragHandle,
}: {
  group: BoardGroup;
  index: number;
  groupOptions: { id: string; name: string }[];
  editMode: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  collapsedCategories: Set<string>;
  onToggleCategoryCollapse: (id: string) => void;
  categoryFilter: Record<string, PurchasingPowerFilterKey | undefined>;
  onCategoryFilterClick: (category: BoardCategory, key: PurchasingPowerFilterKey) => void;
  groupFilter: PurchasingPowerFilterKey | undefined;
  onGroupFilterClick: (key: PurchasingPowerFilterKey) => void;
  addingCategory: boolean;
  onStartAddCategory: () => void;
  onCloseAddCategory: () => void;
  addingItemFor: string | null;
  onStartAddItem: (categoryId: string) => void;
  onCloseAddItem: () => void;
  sharedFundOptions: SharedFundOption[];
  onReorderCategories: (orderedIds: string[]) => void;
  dragRef: (el: HTMLElement | null) => void;
  dragHandlers: React.HTMLAttributes<HTMLElement>;
  isDragging: boolean;
  showDragHandle: boolean;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(group.name);
  const [colorIndex, setColorIndex] = useState<number | null>(group.colorIndex);

  const invalidateBoard = () => queryClient.invalidateQueries(trpc.fundExchange.board.get.queryFilter());
  const updateGroup = useMutation(trpc.fundExchange.groups.update.mutationOptions({ onSuccess: invalidateBoard }));
  const deleteGroup = useMutation(trpc.fundExchange.groups.delete.mutationOptions({ onSuccess: invalidateBoard }));

  const power = group.purchasingPower;

  return (
    // Drag handlers live on the header strip below, not on this whole
    // container: pointer events bubble, so handlers here would also fire for
    // a press on a nested category's own drag handle and drag the group too.
    <div
      ref={dragRef}
      className={`${card} overflow-hidden ${isDragging ? "ring-ring shadow-lg ring-2" : ""}`}
    >
      {isEditing ? (
        <form
          className="bg-primary/5 flex flex-col gap-5 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            updateGroup.mutate({ id: group.id, name, colorIndex }, { onSuccess: () => setIsEditing(false) });
          }}
        >
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className={labelClass}>Name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} required className={input} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={labelClass}>Color</span>
              <ColorSwatchPicker defaultValue={group.colorIndex} onChange={setColorIndex} />
            </label>
          </div>
          <div className="flex gap-3 border-t pt-4">
            <Button type="submit" disabled={updateGroup.isPending}>
              {updateGroup.isPending ? "Saving…" : "Save"}
            </Button>
            <Button type="button" onClick={() => setIsEditing(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div
          {...dragHandlers}
          className="grid grid-cols-[1fr_auto] items-start gap-4 px-5 py-3 text-white"
          style={{
            backgroundColor: groupColor(group.colorIndex, index),
            touchAction: editMode ? "none" : undefined,
          }}
        >
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-expanded={!collapsed}
            className="hover:bg-white/10 -m-1 flex min-w-0 cursor-pointer flex-col items-start gap-0.5 rounded p-1 text-left transition-colors active:bg-white/15"
          >
            <span className="flex items-center gap-2">
              <span aria-hidden className="text-xs text-white/80">{collapsed ? "▸" : "▾"}</span>
              <span className="truncate text-sm font-semibold">{group.name}</span>
              <span className="shrink-0 text-xs text-white/70">
                {group.itemCount} item{group.itemCount === 1 ? "" : "s"}
              </span>
              {group.dedicatedTotal > 0 && (
                <span className="shrink-0 text-xs font-semibold text-green-300">
                  {formatMilliunits(group.dedicatedTotal)} Allocated
                </span>
              )}
            </span>
            <span className="truncate pl-6 text-xs text-white/70">
              {formatMilliunits(group.nonDedicated)} Shared Pool · {formatMilliunits(group.itemsTotal)} Items Total
            </span>
          </button>
          <div className="flex flex-wrap items-center justify-end gap-3">
            <div className="flex gap-2">
              <CapsuleBadge
                color={PP_COLORS.mostExpensive}
                count={power.mostExpensive}
                onClick={() => onGroupFilterClick("mostExpensive")}
                active={groupFilter === "mostExpensive"}
              />
              <CapsuleBadge
                color={PP_COLORS.maxItems}
                count={power.maxItems}
                onClick={() => onGroupFilterClick("maxItems")}
                active={groupFilter === "maxItems"}
              />
              <CapsuleBadge
                color={PP_COLORS.priority}
                count={power.priority}
                onClick={() => onGroupFilterClick("priority")}
                active={groupFilter === "priority"}
              />
            </div>
            <Button size="sm" className="shrink-0" onClick={onStartAddCategory}>
              + Add Category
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
                    if (confirm(`Delete group "${group.name}"? Its categories will become ungrouped, not deleted.`)) {
                      deleteGroup.mutate({ id: group.id });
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
      )}

      {!collapsed && (
        <>
          {addingCategory && <CategoryAddForm groupId={group.id} onDone={onCloseAddCategory} />}
          <CategoryBucket
            categories={group.categories}
            groupOptions={groupOptions}
            editMode={editMode}
            collapsedCategories={collapsedCategories}
            onToggleCategoryCollapse={onToggleCategoryCollapse}
            activeFilter={categoryFilter}
            onCategoryFilterClick={onCategoryFilterClick}
            addingItemFor={addingItemFor}
            onStartAddItem={onStartAddItem}
            onCloseAddItem={onCloseAddItem}
            sharedFundOptions={sharedFundOptions}
            onReorder={onReorderCategories}
          />
        </>
      )}
    </div>
  );
}

export function UngroupedSection({
  categories,
  groupOptions,
  editMode,
  collapsed,
  onToggleCollapse,
  collapsedCategories,
  onToggleCategoryCollapse,
  categoryFilter,
  onCategoryFilterClick,
  groupFilter,
  onGroupFilterClick,
  addingCategory,
  onStartAddCategory,
  onCloseAddCategory,
  addingItemFor,
  onStartAddItem,
  onCloseAddItem,
  sharedFundOptions,
  onReorderCategories,
}: {
  categories: BoardCategory[];
  groupOptions: { id: string; name: string }[];
  editMode: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  collapsedCategories: Set<string>;
  onToggleCategoryCollapse: (id: string) => void;
  categoryFilter: Record<string, PurchasingPowerFilterKey | undefined>;
  onCategoryFilterClick: (category: BoardCategory, key: PurchasingPowerFilterKey) => void;
  groupFilter: PurchasingPowerFilterKey | undefined;
  onGroupFilterClick: (key: PurchasingPowerFilterKey) => void;
  addingCategory: boolean;
  onStartAddCategory: () => void;
  onCloseAddCategory: () => void;
  addingItemFor: string | null;
  onStartAddItem: (categoryId: string) => void;
  onCloseAddItem: () => void;
  sharedFundOptions: SharedFundOption[];
  onReorderCategories: (orderedIds: string[]) => void;
}) {
  if (categories.length === 0) return null;
  const power = categories.reduce(
    (acc, c) => ({
      mostExpensive: acc.mostExpensive + c.purchasingPower.mostExpensive.count,
      maxItems: acc.maxItems + c.purchasingPower.maxItems.count,
      priority: acc.priority + c.purchasingPower.priority.count,
    }),
    { mostExpensive: 0, maxItems: 0, priority: 0 },
  );

  return (
    <div className={`${card} overflow-hidden`}>
      <div className="bg-muted text-foreground grid grid-cols-[1fr_auto] items-center gap-4 px-5 py-3 text-sm font-semibold">
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={!collapsed}
          className="hover:bg-foreground/5 -m-1 flex min-w-0 cursor-pointer items-center gap-2 rounded p-1 text-left transition-colors active:bg-foreground/10"
        >
          <span aria-hidden className="text-muted-foreground text-xs">{collapsed ? "▸" : "▾"}</span>
          <span className="truncate">Ungrouped</span>
        </button>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <div className="flex gap-2">
            <CapsuleBadge color={PP_COLORS.mostExpensive} count={power.mostExpensive} onClick={() => onGroupFilterClick("mostExpensive")} active={groupFilter === "mostExpensive"} />
            <CapsuleBadge color={PP_COLORS.maxItems} count={power.maxItems} onClick={() => onGroupFilterClick("maxItems")} active={groupFilter === "maxItems"} />
            <CapsuleBadge color={PP_COLORS.priority} count={power.priority} onClick={() => onGroupFilterClick("priority")} active={groupFilter === "priority"} />
          </div>
          <Button size="sm" className="shrink-0" onClick={onStartAddCategory}>
            + Add Category
          </Button>
        </div>
      </div>
      {!collapsed && (
        <>
          {addingCategory && <CategoryAddForm groupId={null} onDone={onCloseAddCategory} />}
          <CategoryBucket
            categories={categories}
            groupOptions={groupOptions}
            editMode={editMode}
            collapsedCategories={collapsedCategories}
            onToggleCategoryCollapse={onToggleCategoryCollapse}
            activeFilter={categoryFilter}
            onCategoryFilterClick={onCategoryFilterClick}
            addingItemFor={addingItemFor}
            onStartAddItem={onStartAddItem}
            onCloseAddItem={onCloseAddItem}
            sharedFundOptions={sharedFundOptions}
            onReorder={onReorderCategories}
          />
        </>
      )}
    </div>
  );
}
