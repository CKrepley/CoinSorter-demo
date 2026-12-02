export { formatMilliunits } from "../../_components/goal-category-table";

/** "" (empty input) <-> null. Anything else is dollars -> milliunits. */
export function dollarsToMilliunits(s: string): number | null {
  if (s.trim() === "") return null;
  const parsed = Number(s);
  return Number.isNaN(parsed) ? null : Math.round(parsed * 1000);
}
