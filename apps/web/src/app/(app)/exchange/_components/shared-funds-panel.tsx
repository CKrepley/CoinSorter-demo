"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { Button } from "@coinsorter/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@coinsorter/ui/dialog";

import { useTRPC } from "~/trpc/react";
import { useCategoryCache } from "../../_components/category-cache";
import { useReorderableList } from "../../_hooks/use-reorderable-list";
import { PP_COLORS } from "../_lib/colors";
import { formatMilliunits } from "../_lib/format";
import { resolveLimitAmount } from "../_lib/purchasing-power";
import type { BoardSharedFund } from "../_lib/types";
import { DragHandle } from "../../_components/drag-handle";
import { SharedFundForm } from "./shared-fund-form";

/** One chip per group/category a (non-`applyToAll`) fund is actually scoped
 * to — `display` is null for a plain, undivided match (in `groupIds`/
 * `categoryIds` but no carved-out `groupLimits`/`categoryLimits` entry; see
 * the `SharedFund` schema-file comment) and the formatted amount for one that
 * does carve out a dedicated fixed/percent slice. Previously this only
 * rendered chips for the latter, so a fund scoped to a group/category with no
 * dedicated slice (the common case — most funds just match a whole group,
 * undivided) showed no chip at all. */
interface FundScopeEntry {
  name: string;
  display: string | null;
}

function formatLimit(limit: { type: "fixed" | "percent"; value: number }, fundAmount: number): string {
  return limit.type === "percent"
    ? `${limit.value}% (${formatMilliunits(resolveLimitAmount(limit, fundAmount))})`
    : formatMilliunits(limit.value);
}

function describeScope(
  fund: BoardSharedFund,
  groupsById: Map<string, { name: string }>,
  categoriesById: Map<string, { name: string }>,
): { entries: FundScopeEntry[]; remaining: number } | null {
  const groupIds = fund.groupIds ?? [];
  const categoryIds = fund.categoryIds ?? [];
  if (groupIds.length === 0 && categoryIds.length === 0) return null;
  const amount = fund.amountMilliunits ?? 0;
  const entries = [
    ...groupIds.map((id) => {
      const limit = fund.groupLimits?.[id];
      return { name: groupsById.get(id)?.name ?? "?", display: limit ? formatLimit(limit, amount) : null };
    }),
    ...categoryIds.map((id) => {
      const limit = fund.categoryLimits?.[id];
      return { name: categoriesById.get(id)?.name ?? "?", display: limit ? formatLimit(limit, amount) : null };
    }),
  ];
  return { entries, remaining: fund.remainingAfterLimitsOnly };
}

export function SharedFundsPanel({
  sharedFunds,
  groups,
  ungroupedCategories,
  groupsById,
  categoriesById,
  editMode,
}: {
  sharedFunds: BoardSharedFund[];
  groups: { id: string; name: string; categories: { id: string; name: string }[] }[];
  ungroupedCategories: { id: string; name: string }[];
  groupsById: Map<string, { name: string }>;
  categoriesById: Map<string, { name: string }>;
  editMode: boolean;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [editingFundId, setEditingFundId] = useState<string | null>(null);

  const invalidateBoard = () => queryClient.invalidateQueries(trpc.fundExchange.board.get.queryFilter());

  // The board's own sync only reads the cache (see `syncSharedFundsFromYnab`),
  // so a fresh categories snapshot needs its own invalidation to show up
  // here. The refresh button now lives in the nav's settings menu (a
  // different component instance), so this watches the shared query's last
  // successful fetch time instead of an onSuccess callback wired to a
  // specific mutation call site.
  const { categories } = useCategoryCache();
  const lastFetchedAt = useRef(categories.dataUpdatedAt);
  useEffect(() => {
    if (categories.dataUpdatedAt === lastFetchedAt.current) return;
    lastFetchedAt.current = categories.dataUpdatedAt;
    void invalidateBoard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categories.dataUpdatedAt]);

  const updateFund = useMutation(trpc.fundExchange.sharedFunds.update.mutationOptions({ onSuccess: invalidateBoard }));
  const reorderFunds = useMutation(
    trpc.fundExchange.sharedFunds.reorder.mutationOptions({ onSuccess: invalidateBoard }),
  );

  const reorder = useReorderableList(sharedFunds, (f) => f.id, (orderedIds) => reorderFunds.mutate({ orderedIds }));

  const editingFund = editingFundId == null ? null : (sharedFunds.find((f) => f.id === editingFundId) ?? null);

  return (
    <div className="rounded-xl bg-card p-5 shadow-sm">
      {sharedFunds.length === 0 && (
        <p className="text-muted-foreground text-sm">
          No savings categories yet — add categories under a "Savings" group
          in YNAB and refresh from the settings menu (top right).
        </p>
      )}

      <div className="mt-1 flex justify-center gap-4 overflow-x-auto pb-1">
        {reorder.order.map((fund) => {
          const scope = fund.applyToAll ? null : describeScope(fund, groupsById, categoriesById);
          const hasDedicated = scope?.entries.some((entry) => entry.display != null) ?? false;
          const fundAmount = fund.amountMilliunits ?? 0;
          const isDragging = reorder.draggingId === fund.id;

          return (
            <div
              key={fund.id}
              ref={reorder.registerRow(fund.id)}
              {...(editMode ? reorder.rowHandlers(fund.id) : {})}
              className={`flex w-56 shrink-0 flex-col gap-3 rounded-lg border p-4 ${
                isDragging ? "bg-background shadow-inner" : ""
              }`}
              style={{ touchAction: editMode ? "none" : undefined }}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0 truncate font-medium">{fund.name}</span>
                <div className="flex shrink-0 items-center gap-2">
                  {editMode && (
                    <Button size="sm" onClick={() => setEditingFundId(fund.id)}>
                      Edit
                    </Button>
                  )}
                  {(editMode || reorder.isReordering) && (
                    <DragHandle
                      active
                      onPointerDown={
                        editMode
                          ? (event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              reorder.startDrag(fund.id);
                            }
                          : undefined
                      }
                    />
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {fund.applyToAll ? (
                  <span className="bg-primary/10 text-primary w-fit rounded-full px-2 py-0.5 text-xs font-semibold">All</span>
                ) : scope == null ? (
                  <span className="bg-muted text-muted-foreground w-fit rounded-full px-2 py-0.5 text-xs font-medium">None</span>
                ) : (
                  scope.entries.map((entry, i) =>
                    entry.display != null ? (
                      <span
                        key={`${entry.name}-${i}`}
                        className="rounded-full bg-green-600/10 px-2 py-0.5 text-xs font-semibold text-green-600"
                      >
                        {entry.name}: {entry.display}
                      </span>
                    ) : (
                      <span
                        key={`${entry.name}-${i}`}
                        className="rounded-full bg-sky-600/10 px-2 py-0.5 text-xs font-semibold text-sky-600"
                      >
                        {entry.name}
                      </span>
                    ),
                  )
                )}
                {hasDedicated && scope && (
                  <span className="bg-muted text-muted-foreground rounded-full px-2 py-0.5 text-xs font-medium">
                    {formatMilliunits(scope.remaining)} Shared With Rest
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-1 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Fund Amount</span>
                  <span className="font-bold" style={{ color: PP_COLORS.maxItems }}>
                    {formatMilliunits(fundAmount)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Allocated</span>
                  <span className="text-destructive font-semibold">{formatMilliunits(fund.allocated)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Remaining</span>
                  <span
                    className={`font-semibold ${fund.remaining < 0 ? "text-destructive" : ""}`}
                    style={fund.remaining < 0 ? undefined : { color: PP_COLORS.maxItems }}
                  >
                    {formatMilliunits(fund.remaining)}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <Dialog open={editingFund != null} onOpenChange={(open) => !open && setEditingFundId(null)}>
        <DialogContent className="sm:max-w-2xl">
          {editingFund && (
            <>
              <DialogHeader>
                <DialogTitle>Edit {editingFund.name}</DialogTitle>
              </DialogHeader>
              <SharedFundForm
                fund={editingFund}
                groups={groups}
                ungroupedCategories={ungroupedCategories}
                submitLabel="Save"
                isPending={updateFund.isPending}
                onSubmit={(values) =>
                  updateFund.mutate({ id: editingFund.id, ...values }, { onSuccess: () => setEditingFundId(null) })
                }
                onCancel={() => setEditingFundId(null)}
              />
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
