"use client";

import { createContext, useContext } from "react";

/**
 * Development → Guide. Static, no tRPC: a code-verified reference for how
 * CoinSorter actually works. Rewritten 2026-10-11 from a full crawl of the
 * codebase, reconciled against the original feature map. Where the code and
 * the map disagree, the section says so in a "Map vs. code" callout.
 */

export const card = "rounded-xl border bg-card p-5 shadow-sm";

export type Status = "live" | "partial" | "planned" | "early";

const STATUS_STYLES: Record<Status, string> = {
  live: "bg-emerald-500/10 text-emerald-600",
  partial: "bg-amber-500/10 text-amber-600",
  early: "bg-amber-500/10 text-amber-600",
  planned: "bg-slate-500/15 text-slate-500",
};

const STATUS_LABELS: Record<Status, string> = {
  live: "Implemented",
  partial: "Partially implemented",
  early: "Early / work in progress",
  planned: "Planned / not yet implemented",
};

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span
      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${STATUS_STYLES[status]}`}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}

export function Code({ children }: { children: React.ReactNode }) {
  return (
    <code className="bg-muted rounded px-1 py-0.5 text-[0.8em] break-words">
      {children}
    </code>
  );
}

export function Discrepancy({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
      <p className="mb-1 text-xs font-bold tracking-wide text-amber-600 uppercase">
        Map vs. code discrepancy
      </p>
      <div className="flex flex-col gap-1.5">{children}</div>
    </div>
  );
}

export function Planned({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-slate-500/40 bg-slate-500/10 p-3 text-sm">
      <p className="mb-1 text-xs font-bold tracking-wide text-slate-500 uppercase">
        Planned / not yet implemented
      </p>
      <div className="flex flex-col gap-1.5">{children}</div>
    </div>
  );
}

export function Example({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-sky-500/40 bg-sky-500/10 p-3 text-sm">
      <p className="mb-1 text-xs font-bold tracking-wide text-sky-600 uppercase">
        Worked example
      </p>
      <div className="flex flex-col gap-1.5">{children}</div>
    </div>
  );
}

export function Limits({ items }: { items: React.ReactNode[] }) {
  return (
    <div className="text-sm">
      <p className="text-muted-foreground mb-1 text-xs font-bold tracking-wide uppercase">
        Known limitations &amp; edge cases
      </p>
      <ul className="ml-5 list-disc space-y-1">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

export function Rows({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-[11rem_1fr]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground font-medium">{k}</dt>
          <dd className="min-w-0 break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <ol className="space-y-2 text-sm">
      {items.map((item, i) => (
        <li key={i} className="flex gap-3">
          <span className="bg-primary text-primary-foreground flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold">
            {i + 1}
          </span>
          <span className="min-w-0 pt-0.5">{item}</span>
        </li>
      ))}
    </ol>
  );
}

export function Tip({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-sky-500/40 bg-sky-500/10 p-3 text-sm">
      <span className="mr-1 text-xs font-bold tracking-wide text-sky-600 uppercase">
        Tip
      </span>
      {children}
    </div>
  );
}

export function Careful({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm">
      <span className="mr-1 text-xs font-bold tracking-wide text-red-600 uppercase">
        Careful
      </span>
      {children}
    </div>
  );
}

/** Id of the numbered feature (f1…f17) currently shown on the Features tab. */
export const ActiveFeatureContext = createContext<string | null>(null);

export function Feature({
  id,
  num,
  name,
  status,
  children,
}: {
  id: string;
  num?: number;
  name: string;
  status?: Status;
  children: React.ReactNode;
}) {
  const active = useContext(ActiveFeatureContext);
  // Inside a TopicLayout only the selected topic renders; elsewhere (no
  // provider) every card shows.
  if (active !== null && active !== id) return null;
  return (
    <article id={id} className={`${card} flex scroll-mt-24 flex-col gap-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-bold">
          {num != null && (
            <span className="text-muted-foreground mr-2">{num}.</span>
          )}
          {name}
        </h3>
        {status && <StatusBadge status={status} />}
      </div>
      {children}
    </article>
  );
}

export function GuideSection({
  id,
  title,
  subtitle,
  children,
}: {
  id: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="flex scroll-mt-24 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold">{title}</h2>
        {subtitle && (
          <p className="text-muted-foreground max-w-4xl text-sm">{subtitle}</p>
        )}
      </div>
      {children}
    </section>
  );
}

export function SimpleTable({
  head,
  rows,
}: {
  head: string[];
  rows: React.ReactNode[][];
}) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted/50 text-xs uppercase">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-3 py-2 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-t align-top">
              {row.map((cell, j) => (
                <td key={j} className="px-3 py-2">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
