/**
 * Shared "apply real YNAB writes for a list of splits, one at a time, stop
 * at the first failure" loop — used by every real-write path this firewall
 * covers (distribution, direct distribution, transfer, sweep), for both the
 * apply direction (positive deltas) and the reverse direction (opposite
 * deltas). Never parallelizes writes: sequential PATCHes are a deliberate
 * choice to stay a good citizen of YNAB's 200-requests/hour limit and to
 * make "how far did it get" unambiguous when something fails partway.
 *
 * `applyOne` does whatever it takes to apply ONE split (a single
 * `applyCategoryBudgetDelta` call for a single-leg move; two calls plus a
 * best-effort same-split compensating write if the second leg fails, for a
 * two-leg move) and should throw on total failure. The caller is
 * responsible for persisting each split's own applied/appliedError state
 * (this helper doesn't touch the DB) — see `applyDistribution` in
 * `distribution.ts` for the reference call site.
 */
export async function applySplitsSequentially<S>(
  splits: S[],
  applyOne: (split: S, index: number) => Promise<void>,
): Promise<{ appliedCount: number; failedAt: number | null; error: string | null }> {
  for (const [i, split] of splits.entries()) {
    try {
      await applyOne(split, i);
    } catch (err) {
      return {
        appliedCount: i,
        failedAt: i,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
  return { appliedCount: splits.length, failedAt: null, error: null };
}
