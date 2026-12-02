"use client";

/** One bigger, colored figure in the page's top summary row — replaces the
 * old small plain-text stat lines so the headline numbers read at a glance. */
export function StatChip({
  label,
  value,
  colorClass,
}: {
  label: string;
  value: string;
  colorClass: string;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
        {label}
      </span>
      <span className={`text-2xl font-bold tabular-nums ${colorClass}`}>
        {value}
      </span>
    </div>
  );
}
