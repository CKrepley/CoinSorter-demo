"use client";

import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { BoardGroup, BoardItem } from "../_lib/types";
import { useTRPC } from "~/trpc/react";
import { formatMilliunits } from "../_lib/format";
import { card } from "../_lib/styles";

interface FlatRow {
  item: BoardItem;
  groupName: string;
  categoryName: string;
}

const UNGROUPED_LABEL = "Ungrouped";

/** Compact table-row thumbnail — `ItemImage` (items-panel.tsx) is fixed at
 * h-16/w-16, too large for a dense priority table row, so this is its own
 * smaller variant rather than adding a size prop to a component with exactly
 * one other, differently-sized, call site. */
function Thumbnail({ src, alt }: { src: string | null; alt: string }) {
  if (!src) {
    return (
      <div className="border-input bg-background text-muted-foreground flex h-10 w-10 shrink-0 items-center justify-center rounded-md border text-center text-[8px]">
        No image
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- arbitrary retailer URLs, see ItemImage's own identical comment.
    <img src={src} alt={alt} className="border-input h-10 w-10 shrink-0 rounded-md border object-cover" />
  );
}

/**
 * The Exchange page's "Priority Mode" — flattens every leaf-node item across
 * every group/category into one combined table, sorted by the SAME
 * `priorityRank` field each category's own list already sorts by (see the
 * `FundItem.priorityRank` schema-file comment: it's one shared ranking space
 * across the whole board, not reset per category). That's what makes turning
 * this off just work: a category's own list re-filters down to its own items
 * in that same underlying order, so "priority within category" falls out for
 * free without a second stored value — e.g. an item ranked 4th here with no
 * other in-category item ranked lower reads as that category's own #1.
 *
 * Reordering here (up/down arrows or typing a target position) always
 * operates on the FULL board-wide id list, so it's a genuine global
 * re-rank — as opposed to `ItemsPanel`'s own up/down arrows, which stay
 * scoped to one category and never touch this table's cross-category
 * interleaving. Neither ever touches `FundGroup`/`FundCategory`'s own
 * priority order — only which item ranks where within the shared item
 * ranking space.
 */
export function PriorityModeTable({
  groups,
  ungroupedCategories,
  editMode,
}: {
  groups: BoardGroup[];
  ungroupedCategories: BoardGroup["categories"];
  editMode: boolean;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const invalidateBoard = () =>
    queryClient.invalidateQueries(trpc.fundExchange.board.get.queryFilter());

  const moveItem = useMutation(
    trpc.fundExchange.items.moveGlobal.mutationOptions({
      onSuccess: invalidateBoard,
    }),
  );
  const reorderItems = useMutation(
    trpc.fundExchange.items.reorder.mutationOptions({
      onSuccess: invalidateBoard,
    }),
  );

  const [editingPosition, setEditingPosition] = useState<{
    id: string;
    value: string;
  } | null>(null);

  const rows = useMemo(() => {
    const flat: FlatRow[] = [];
    for (const group of groups) {
      for (const category of group.categories) {
        for (const item of category.items) {
          flat.push({
            item,
            groupName: group.name,
            categoryName: category.name,
          });
        }
      }
    }
    for (const category of ungroupedCategories) {
      for (const item of category.items) {
        flat.push({
          item,
          groupName: UNGROUPED_LABEL,
          categoryName: category.name,
        });
      }
    }
    return flat.sort((a, b) => a.item.priorityRank - b.item.priorityRank);
  }, [groups, ungroupedCategories]);

  const isPending = moveItem.isPending || reorderItems.isPending;

  function commitPosition(id: string, rawValue: string) {
    setEditingPosition(null);
    const currentIndex = rows.findIndex((row) => row.item.id === id);
    if (currentIndex === -1) return;
    const targetIndex =
      Math.max(1, Math.min(rows.length, Number(rawValue) || currentIndex + 1)) -
      1;
    if (targetIndex === currentIndex) return;

    const orderedIds = rows.map((row) => row.item.id);
    const [moved] = orderedIds.splice(currentIndex, 1);
    if (moved) orderedIds.splice(targetIndex, 0, moved);
    reorderItems.mutate({ orderedIds });
  }

  if (rows.length === 0) {
    return (
      <div className={`${card} p-8 text-center`}>
        <p className="text-muted-foreground text-sm">
          No items yet — add a group, category, and item to get started.
        </p>
      </div>
    );
  }

  return (
    <div className={`${card} overflow-x-auto p-2`}>
      <table className="w-full min-w-[40rem] text-sm">
        <thead>
          <tr className="text-muted-foreground border-b text-left text-xs font-medium tracking-wide uppercase">
            <th className="px-3 py-2">#</th>
            <th className="px-3 py-2">Picture</th>
            <th className="px-3 py-2">Item</th>
            <th className="px-3 py-2">Group</th>
            <th className="px-3 py-2">Category</th>
            <th className="px-3 py-2 text-right">Price</th>
            {editMode && <th className="px-3 py-2 text-right">Order</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const position = index + 1;
            const editingValue =
              editingPosition?.id === row.item.id
                ? editingPosition.value
                : null;
            return (
              <tr key={row.item.id} className="border-b last:border-0">
                <td className="text-muted-foreground px-3 py-2 tabular-nums">
                  {position}
                </td>
                <td className="px-3 py-2">
                  <Thumbnail src={row.item.imageUrl} alt={row.item.name} />
                </td>
                <td className="max-w-xs truncate px-3 py-2 font-medium">
                  {row.item.name}
                </td>
                <td className="text-muted-foreground px-3 py-2">
                  {row.groupName}
                </td>
                <td className="text-muted-foreground px-3 py-2">
                  {row.categoryName}
                </td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums">
                  {row.item.priceMilliunits != null
                    ? formatMilliunits(row.item.priceMilliunits)
                    : "—"}
                </td>
                {editMode && (
                  <td className="px-3 py-2">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={index === 0 || isPending}
                        onClick={() =>
                          moveItem.mutate({ id: row.item.id, direction: -1 })
                        }
                        className="text-muted-foreground hover:bg-muted hover:text-foreground flex h-6 w-6 cursor-pointer items-center justify-center rounded transition active:scale-90 disabled:cursor-not-allowed disabled:opacity-25"
                        aria-label="Move Up"
                      >
                        ▲
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={rows.length}
                        value={editingValue ?? position}
                        disabled={isPending}
                        onFocus={() =>
                          setEditingPosition({
                            id: row.item.id,
                            value: String(position),
                          })
                        }
                        onChange={(e) =>
                          setEditingPosition({
                            id: row.item.id,
                            value: e.target.value,
                          })
                        }
                        onBlur={(e) =>
                          commitPosition(row.item.id, e.target.value)
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") e.currentTarget.blur();
                        }}
                        className="border-input bg-background focus:border-primary w-14 [appearance:textfield] rounded-md border px-1.5 py-1 text-right text-xs shadow-sm focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        aria-label="Set Priority Position"
                      />
                      <button
                        type="button"
                        disabled={index === rows.length - 1 || isPending}
                        onClick={() =>
                          moveItem.mutate({ id: row.item.id, direction: 1 })
                        }
                        className="text-muted-foreground hover:bg-muted hover:text-foreground flex h-6 w-6 cursor-pointer items-center justify-center rounded transition active:scale-90 disabled:cursor-not-allowed disabled:opacity-25"
                        aria-label="Move Down"
                      >
                        ▼
                      </button>
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
