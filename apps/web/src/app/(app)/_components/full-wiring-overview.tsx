"use client";

import { useLayoutEffect, useRef, useState } from "react";

import type { RouterOutputs } from "@coinsorter/api";

const PALETTE = [
  "#6366f1",
  "#22c55e",
  "#f59e0b",
  "#ec4899",
  "#06b6d4",
  "#a855f7",
  "#ef4444",
  "#84cc16",
  "#0ea5e9",
  "#f97316",
];

function paletteColor(index: number): string {
  return PALETTE[index % PALETTE.length] ?? "var(--muted-foreground)";
}

function compareNames(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

interface OverviewCategory {
  id: string;
  name: string;
}

/** Barycenter-sorts `items` by the average position of each one's neighbors
 * in the *other* column (given as index lists in `neighborPositions`, keyed
 * by this item's own id) — the standard heuristic for reducing crossings in
 * a layered/Sankey-style diagram. Not an exact minimum (that's NP-hard in
 * general); a handful of alternating passes just nudges each column toward
 * its neighbors until it settles. An item with no neighbor on that side
 * keeps its incoming (alphabetical) relative order, sorted after every item
 * that does have one — an unwired category never wedges itself into the
 * middle of a wired cluster and stretches its wires apart. */
function barycenterSort(
  items: OverviewCategory[],
  neighborPositions: Map<string, number[]>,
): OverviewCategory[] {
  const originalIndex = new Map(items.map((item, i) => [item.id, i]));
  return items
    .map((item) => {
      const positions = neighborPositions.get(item.id);
      const score =
        positions && positions.length > 0
          ? positions.reduce((sum, p) => sum + p, 0) / positions.length
          : null;
      return { item, score, original: originalIndex.get(item.id) ?? 0 };
    })
    .sort((a, b) => {
      if (a.score != null && b.score != null) return a.score - b.score || a.original - b.original;
      if (a.score != null) return -1;
      if (b.score != null) return 1;
      return a.original - b.original;
    })
    .map((entry) => entry.item);
}

/**
 * Reorders all three columns to reduce how much the Funds↔Spending and
 * Spending↔Savings wires cross, instead of the plain alphabetical order
 * every column started in. Funds↔Spending alone would have zero crossings
 * if Spending were grouped into contiguous per-hub blocks (each Spending
 * category has at most one Funds hub), but Spending↔Savings is an
 * independent partition of the same column, so the two sides generally
 * can't both be crossing-free at once — this alternates a few barycenter
 * passes (reorder Funds/Savings by their wired Spending categories' current
 * positions, then reorder Spending by its wired hubs' current positions,
 * repeat) to settle on a reasonable compromise for both sides at once.
 */
function reorderColumnsToReduceCrossings(
  spendingCategories: OverviewCategory[],
  fundsCategories: OverviewCategory[],
  savingsCategories: OverviewCategory[],
  fundsIdBySpendingId: Map<string, string>,
  savingsIdBySpendingId: Map<string, string>,
): { funds: OverviewCategory[]; spending: OverviewCategory[]; savings: OverviewCategory[] } {
  let fundsOrder = fundsCategories;
  let spendingOrder = spendingCategories;
  let savingsOrder = savingsCategories;

  const PASSES = 4;
  for (let pass = 0; pass < PASSES; pass++) {
    const spendingIndex = new Map(spendingOrder.map((c, i) => [c.id, i]));

    const fundsNeighbors = new Map<string, number[]>();
    for (const [spendingId, fundsId] of fundsIdBySpendingId) {
      const pos = spendingIndex.get(spendingId);
      if (pos == null) continue;
      const list = fundsNeighbors.get(fundsId) ?? [];
      list.push(pos);
      fundsNeighbors.set(fundsId, list);
    }
    const savingsNeighbors = new Map<string, number[]>();
    for (const [spendingId, savingsId] of savingsIdBySpendingId) {
      const pos = spendingIndex.get(spendingId);
      if (pos == null) continue;
      const list = savingsNeighbors.get(savingsId) ?? [];
      list.push(pos);
      savingsNeighbors.set(savingsId, list);
    }
    fundsOrder = barycenterSort(fundsOrder, fundsNeighbors);
    savingsOrder = barycenterSort(savingsOrder, savingsNeighbors);

    const fundsIndex = new Map(fundsOrder.map((c, i) => [c.id, i]));
    const savingsIndex = new Map(savingsOrder.map((c, i) => [c.id, i]));
    const spendingNeighbors = new Map<string, number[]>();
    for (const cat of spendingOrder) {
      const positions: number[] = [];
      const fundsId = fundsIdBySpendingId.get(cat.id);
      const fundsPos = fundsId != null ? fundsIndex.get(fundsId) : undefined;
      if (fundsPos != null) positions.push(fundsPos);
      const savingsId = savingsIdBySpendingId.get(cat.id);
      const savingsPos = savingsId != null ? savingsIndex.get(savingsId) : undefined;
      if (savingsPos != null) positions.push(savingsPos);
      if (positions.length > 0) spendingNeighbors.set(cat.id, positions);
    }
    spendingOrder = barycenterSort(spendingOrder, spendingNeighbors);
  }

  return { funds: fundsOrder, spending: spendingOrder, savings: savingsOrder };
}

interface WirePath {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
}

/**
 * Read-only overview of the *whole* money-routing chain in one glance —
 * Funds ⇄ Spending (edited above, in this same section) joined through
 * Spending ⇄ Savings (edited below), with Spending as the shared middle
 * column. Deliberately not interactive (no arm/click-to-wire, no
 * hide/reorder) and skips the colored pill/badge chips the two editable
 * diagrams above and below use — just plain name labels — since this is
 * purely "here's the full picture," not a place to edit anything. A
 * Spending category's own color ties both of its wires together (its
 * Funds source line and its Savings destination line share one color), so
 * a full chain reads as one visual path even though it's really two
 * independent tables (`reservoir.wires` and `savingsSweep.wires`).
 */
export function FullWiringOverview({
  categories,
  fundsSpendingWires,
  sweepWires,
}: {
  categories: RouterOutputs["distribution"]["categories"]["list"];
  fundsSpendingWires: { savingsCategoryId: string; spendingCategoryId: string }[] | undefined;
  sweepWires:
    | { spendingCategoryId: string; savingsCategoryId: string | null; savingsCategoryNameSnapshot: string | null }[]
    | undefined;
}) {
  const [paths, setPaths] = useState<WirePath[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);
  const fundsRefs = useRef(new Map<string, HTMLElement>());
  const spendingRefs = useRef(new Map<string, HTMLElement>());
  const savingsRefs = useRef(new Map<string, HTMLElement>());

  const fundsGroup = categories?.categoryGroups.find((g) => !g.hidden && g.name === "Funds");
  const spendingGroup = categories?.categoryGroups.find((g) => !g.hidden && g.name === "Spending");
  const savingsGroup = categories?.categoryGroups.find((g) => !g.hidden && g.name === "Savings");

  const alphabeticalFundsCategories: OverviewCategory[] = (fundsGroup?.categories ?? [])
    .filter((c) => !c.hidden)
    .map((c) => ({ id: c.id, name: c.name }))
    .sort((a, b) => compareNames(a.name, b.name));
  const alphabeticalSpendingCategories: OverviewCategory[] = (spendingGroup?.categories ?? [])
    .filter((c) => !c.hidden)
    .map((c) => ({ id: c.id, name: c.name }))
    .sort((a, b) => compareNames(a.name, b.name));
  const alphabeticalSavingsCategories: OverviewCategory[] = (savingsGroup?.categories ?? [])
    .filter((c) => !c.hidden)
    .map((c) => ({ id: c.id, name: c.name }))
    .sort((a, b) => compareNames(a.name, b.name));

  const fundsIdBySpendingId = new Map(
    (fundsSpendingWires ?? []).map((w) => [w.spendingCategoryId, w.savingsCategoryId]),
  );
  const savingsIdBySpendingId = new Map(
    (sweepWires ?? [])
      .filter((w): w is typeof w & { savingsCategoryId: string } => w.savingsCategoryId != null)
      .map((w) => [w.spendingCategoryId, w.savingsCategoryId]),
  );

  // Alphabetical order is just the heuristic's starting point/tiebreaker —
  // the order actually rendered below is nudged to reduce how much the
  // wires cross (see `reorderColumnsToReduceCrossings`'s own doc comment).
  const {
    funds: fundsCategories,
    spending: spendingCategories,
    savings: savingsCategories,
  } = reorderColumnsToReduceCrossings(
    alphabeticalSpendingCategories,
    alphabeticalFundsCategories,
    alphabeticalSavingsCategories,
    fundsIdBySpendingId,
    savingsIdBySpendingId,
  );

  // One color per Spending category that's wired to at least one side —
  // shared by both of its lines (Funds source + Savings destination) so a
  // full chain reads as one path. Unwired Spending categories get no color
  // at all (nothing to draw).
  const colorBySpendingId = new Map<string, string>();
  let colorIndex = 0;
  for (const cat of spendingCategories) {
    if (fundsIdBySpendingId.has(cat.id) || savingsIdBySpendingId.has(cat.id)) {
      colorBySpendingId.set(cat.id, paletteColor(colorIndex));
      colorIndex++;
    }
  }
  // A hub (Funds/Savings) node's own dot just borrows the color of whichever
  // wired Spending category it hit first — it can genuinely back several
  // differently-colored Spending categories, so this is a simplification,
  // not a precise "this hub is color X" fact; the lines themselves are
  // always correctly colored per Spending category regardless.
  const colorByFundsId = new Map<string, string>();
  for (const [spendingId, fundsId] of fundsIdBySpendingId) {
    const color = colorBySpendingId.get(spendingId);
    if (color && !colorByFundsId.has(fundsId)) colorByFundsId.set(fundsId, color);
  }
  const colorBySavingsId = new Map<string, string>();
  for (const [spendingId, savingsId] of savingsIdBySpendingId) {
    const color = colorBySpendingId.get(spendingId);
    if (color && !colorBySavingsId.has(savingsId)) colorBySavingsId.set(savingsId, color);
  }

  useLayoutEffect(() => {
    function recompute() {
      const container = containerRef.current;
      if (!container) return;
      const containerRect = container.getBoundingClientRect();
      const next: WirePath[] = [];

      for (const [spendingId, fundsId] of fundsIdBySpendingId) {
        const fundsEl = fundsRefs.current.get(fundsId);
        const spendingEl = spendingRefs.current.get(spendingId);
        const color = colorBySpendingId.get(spendingId);
        if (!fundsEl || !spendingEl || !color) continue;
        const fundsRect = fundsEl.getBoundingClientRect();
        const spendingRect = spendingEl.getBoundingClientRect();
        next.push({
          id: `funds-${spendingId}`,
          x1: fundsRect.right - containerRect.left,
          y1: fundsRect.top + fundsRect.height / 2 - containerRect.top,
          x2: spendingRect.left - containerRect.left,
          y2: spendingRect.top + spendingRect.height / 2 - containerRect.top,
          color,
        });
      }

      for (const [spendingId, savingsId] of savingsIdBySpendingId) {
        const spendingEl = spendingRefs.current.get(spendingId);
        const savingsEl = savingsRefs.current.get(savingsId);
        const color = colorBySpendingId.get(spendingId);
        if (!spendingEl || !savingsEl || !color) continue;
        const spendingRect = spendingEl.getBoundingClientRect();
        const savingsRect = savingsEl.getBoundingClientRect();
        next.push({
          id: `savings-${spendingId}`,
          x1: spendingRect.right - containerRect.left,
          y1: spendingRect.top + spendingRect.height / 2 - containerRect.top,
          x2: savingsRect.left - containerRect.left,
          y2: savingsRect.top + savingsRect.height / 2 - containerRect.top,
          color,
        });
      }

      setPaths(next);
    }

    recompute();
    window.addEventListener("resize", recompute);
    return () => window.removeEventListener("resize", recompute);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categories, fundsSpendingWires, sweepWires]);

  if (!fundsGroup || !spendingGroup || !savingsGroup) {
    return (
      <p className="text-muted-foreground text-sm">
        Needs the "Funds", "Spending", and "Savings" category groups all present in the cached
        YNAB data.
      </p>
    );
  }

  const columns: { title: string; categories: OverviewCategory[]; refs: React.MutableRefObject<Map<string, HTMLElement>> }[] = [
    { title: "Funds", categories: fundsCategories, refs: fundsRefs },
    { title: "Spending", categories: spendingCategories, refs: spendingRefs },
    { title: "Savings", categories: savingsCategories, refs: savingsRefs },
  ];

  return (
    <div ref={containerRef} className="relative flex justify-between gap-10">
      <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
        {paths.map((path) => {
          const midX = (path.x1 + path.x2) / 2;
          return (
            <path
              key={path.id}
              d={`M ${path.x1} ${path.y1} C ${midX} ${path.y1}, ${midX} ${path.y2}, ${path.x2} ${path.y2}`}
              stroke={path.color}
              strokeWidth={2}
              fill="none"
              opacity={0.7}
            />
          );
        })}
      </svg>

      {columns.map(({ title, categories: cats, refs }) => (
        <div key={title} className="relative z-10 flex min-w-48 shrink-0 flex-col gap-2">
          <h3 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
            {title}
          </h3>
          {cats.length === 0 && (
            <p className="text-muted-foreground text-sm">No categories in the {title} group.</p>
          )}
          {cats.map((cat) => {
            const color =
              title === "Funds"
                ? colorByFundsId.get(cat.id)
                : title === "Savings"
                  ? colorBySavingsId.get(cat.id)
                  : colorBySpendingId.get(cat.id);
            return (
              <div
                key={cat.id}
                ref={(el) => {
                  if (el) refs.current.set(cat.id, el);
                  else refs.current.delete(cat.id);
                }}
                className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm"
              >
                <span
                  aria-hidden="true"
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: color ?? "var(--border)" }}
                />
                <span className="whitespace-nowrap">{cat.name}</span>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
