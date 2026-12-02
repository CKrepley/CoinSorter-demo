export interface PlanListEntry {
  id: string;
  /** This entry's position among its siblings — lower runs first and gets
   * first claim on the shared pool. Callers pass each entry's already-sorted
   * array index (see `orderedGroups`/`nonHiddenCategories` in
   * `emergency-section.tsx`), not a raw stored `priorityRank` column, since
   * a null/untouched rank already falls back to a fixed default order
   * before this function ever sees it. */
  priorityRank: number;
  targetMilliunits: number;
  /** This entry's own directly-set pool, straight from its stored
   * %-funded-of-its-own-target — not yet checked against anyone else's
   * claim on the same pool. */
  currentPoolMilliunits: number;
}

export interface PlanListResult {
  /** The most this entry could be dragged/typed to right now — whatever
   * capacity is left after every higher-priority entry has already taken
   * its own (already-clamped) share. */
  maxFundedPercent: number;
  /** `currentPoolMilliunits` brought inside `maxFundedPercent` if it wasn't
   * already — the enforced, always-in-capacity value every part of the UI
   * should actually render and total, regardless of whether the stored
   * value has caught up yet. */
  clampedPoolMilliunits: number;
  clampedFundedPercent: number;
  /** True when `currentPoolMilliunits` exceeded capacity and had to be
   * brought down — the caller uses this to know which rows' stored
   * %-funded needs correcting in the database (see `emergency-section.tsx`'s
   * reconciliation effect). */
  wasClamped: boolean;
}

/**
 * The Emergency section's entire allocation rule, per the section's own
 * rules outline (Section 5): priority order *is* the algorithm, not a
 * display hint layered on top of independently-computed math. Walk the
 * given entries once, highest priority first (lowest `priorityRank`). Each
 * entry's ceiling is whatever of `poolMilliunits` is left after every
 * earlier entry has already taken its own (already-clamped) share — never a
 * ceiling recomputed symmetrically against every sibling's live value
 * regardless of order, which is what let the old chart's rows disagree with
 * each other.
 *
 * A $0-target entry (`targetMilliunits <= 0`) always resolves to a 0%
 * ceiling and never consumes any of the pool — callers render those as a
 * static "fully funded" state instead of a bar (see `hasTarget` in
 * `priority-bars.tsx`), same as before this rebuild.
 */
export function computePlanAllocation(
  entries: PlanListEntry[],
  poolMilliunits: number,
): Map<string, PlanListResult> {
  const ordered = [...entries].sort((a, b) => a.priorityRank - b.priorityRank);
  const results = new Map<string, PlanListResult>();
  let remainingMilliunits = Math.max(0, poolMilliunits);

  for (const entry of ordered) {
    const ceilingMilliunits = Math.max(
      0,
      Math.min(entry.targetMilliunits, remainingMilliunits),
    );
    const maxFundedPercent =
      entry.targetMilliunits > 0
        ? Math.max(
            0,
            Math.min(100, (ceilingMilliunits / entry.targetMilliunits) * 100),
          )
        : 0;
    const clampedPoolMilliunits = Math.max(
      0,
      Math.min(entry.currentPoolMilliunits, ceilingMilliunits),
    );
    const clampedFundedPercent =
      entry.targetMilliunits > 0
        ? (clampedPoolMilliunits / entry.targetMilliunits) * 100
        : 0;
    results.set(entry.id, {
      maxFundedPercent,
      clampedPoolMilliunits,
      clampedFundedPercent,
      // A half-milliunit (twentieth of a cent) tolerance so floating-point
      // noise from repeated %-of-target math never reads as "needs fixing"
      // and re-fires the reconciliation effect forever.
      wasClamped: entry.currentPoolMilliunits - clampedPoolMilliunits > 0.5,
    });
    remainingMilliunits = Math.max(
      0,
      remainingMilliunits - clampedPoolMilliunits,
    );
  }

  return results;
}
