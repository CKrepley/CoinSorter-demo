"use client";

import { useState } from "react";

import type { PayoffResult } from "../_lib/amortization";
import { monthsFromNowDate, monthsToYearsLabel } from "../_lib/amortization";
import { formatUsd, formatUsdPrecise } from "../_lib/format";

// Same validated categorical pair as mortgage/_components/payoff-chart.tsx
// (dataviz skill's palette checker, light + dark) — baseline is always blue,
// the speculative scenario is always green.
const BASELINE_COLOR = "#3b82f6";
const SCENARIO_COLOR = "#16a34a";

const WIDTH = 720;
const HEIGHT = 380;
const MARGIN = { top: 24, right: 24, bottom: 36, left: 68 };
const PLOT_WIDTH = WIDTH - MARGIN.left - MARGIN.right;
const PLOT_HEIGHT = HEIGHT - MARGIN.top - MARGIN.bottom;

function niceMax(n: number): number {
  if (n <= 0) return 1;
  const magnitude = Math.pow(10, Math.floor(Math.log10(n)));
  const residual = n / magnitude;
  const niceResidual = residual <= 1 ? 1 : residual <= 2 ? 2 : residual <= 5 ? 5 : 10;
  return niceResidual * magnitude;
}

function pathFor(
  points: { month: number; balance: number }[],
  maxMonth: number,
  maxBalance: number,
): string {
  return points
    .map((p, i) => {
      const x = MARGIN.left + (p.month / maxMonth) * PLOT_WIDTH;
      const y = MARGIN.top + PLOT_HEIGHT - (p.balance / maxBalance) * PLOT_HEIGHT;
      return `${i === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(" ");
}

/** Clips a series to the plotted window; a finite series that finishes
 * early is padded with a flat $0 tail out to `maxMonth` so it visually
 * spans the full chart width like mortgage's chart does. A still-climbing
 * `neverPaysOff` series is just clipped — there's nothing to pad it with. */
function clipAndPad(result: PayoffResult, maxMonth: number): { month: number; balance: number }[] {
  const clipped = result.points.filter((p) => p.month <= maxMonth);
  if (result.neverPaysOff || result.payoffMonths >= maxMonth) return clipped;
  return [...clipped, { month: maxMonth, balance: 0 }];
}

export function PayoffChart({
  baseline,
  scenario,
  baselineLabel = "Minimum payment only",
  scenarioLabel = "With your changes",
  ariaLabel = "Debt payoff balance over time",
}: {
  baseline: PayoffResult;
  scenario: PayoffResult;
  baselineLabel?: string;
  scenarioLabel?: string;
  ariaLabel?: string;
}) {
  const [hoverMonth, setHoverMonth] = useState<number | null>(null);

  // Never-pays-off series would otherwise stretch the chart to the full
  // 100-year MAX_MONTHS cap — cap the plotted window at whichever series
  // DOES finish, or 10 years if neither does, and let the summary's
  // "never pays off" badge carry the real story instead of an unreadable
  // 1200-month axis.
  const finiteMonths = [baseline, scenario]
    .filter((r) => !r.neverPaysOff)
    .map((r) => r.payoffMonths);
  const maxMonth = Math.max(finiteMonths.length ? Math.max(...finiteMonths) : 120, 1);

  const maxBalanceRaw = Math.max(baseline.points[0]?.balance ?? 0, scenario.points[0]?.balance ?? 0);
  const maxBalance = niceMax(maxBalanceRaw);

  const baselinePoints = clipAndPad(baseline, maxMonth);
  const scenarioPoints = clipAndPad(scenario, maxMonth);

  const series = [
    { key: "baseline" as const, label: baselineLabel, color: BASELINE_COLOR, points: baselinePoints },
    { key: "scenario" as const, label: scenarioLabel, color: SCENARIO_COLOR, points: scenarioPoints },
  ];

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * maxBalance);
  const xTickCount = Math.min(6, Math.max(2, Math.round(maxMonth / 12)));
  const xTicks = Array.from({ length: xTickCount + 1 }, (_, i) => Math.round((i / xTickCount) * maxMonth));

  // Points are one-per-month up to payoffMonths, then (for a finite series
  // that finishes before maxMonth) one padding point at maxMonth — indexing
  // directly by month is exact in the contiguous region, and clamps into
  // the flat $0 padding point for any month past payoff (same trick
  // mortgage's chart uses).
  function balanceAt(points: { month: number; balance: number }[], month: number): number {
    return points[Math.min(month, points.length - 1)]?.balance ?? 0;
  }

  function handleMove(e: React.MouseEvent<SVGRectElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const xFrac = (e.clientX - rect.left) / rect.width;
    const month = Math.round(Math.min(1, Math.max(0, xFrac)) * maxMonth);
    setHoverMonth(month);
  }

  const hoverX = hoverMonth == null ? null : MARGIN.left + (hoverMonth / maxMonth) * PLOT_WIDTH;

  return (
    <div className="relative flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-4 text-sm">
        {series.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 rounded-full" style={{ backgroundColor: s.color }} />
            <span className="text-muted-foreground">{s.label}</span>
          </span>
        ))}
      </div>

      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={ariaLabel}
        className="h-[520px] w-full"
        preserveAspectRatio="xMidYMid meet"
      >
        {yTicks.map((tick) => {
          const y = MARGIN.top + PLOT_HEIGHT - (tick / maxBalance) * PLOT_HEIGHT;
          return (
            <g key={tick}>
              <line
                x1={MARGIN.left}
                x2={WIDTH - MARGIN.right}
                y1={y}
                y2={y}
                className="stroke-border"
                strokeWidth={1}
              />
              <text
                x={MARGIN.left - 8}
                y={y}
                textAnchor="end"
                dominantBaseline="middle"
                className="fill-muted-foreground text-[10px]"
              >
                {formatUsd(tick)}
              </text>
            </g>
          );
        })}

        {xTicks.map((m) => {
          const x = MARGIN.left + (m / maxMonth) * PLOT_WIDTH;
          return (
            <text
              key={m}
              x={x}
              y={HEIGHT - MARGIN.bottom + 16}
              textAnchor="middle"
              className="fill-muted-foreground text-[10px]"
            >
              {monthsFromNowDate(m).getFullYear()}
            </text>
          );
        })}

        {series.map((s) => (
          <path
            key={s.key}
            d={pathFor(s.points, maxMonth, maxBalance)}
            fill="none"
            stroke={s.color}
            strokeWidth={2}
            strokeLinecap="round"
          />
        ))}

        {hoverX != null && (
          <line
            x1={hoverX}
            x2={hoverX}
            y1={MARGIN.top}
            y2={MARGIN.top + PLOT_HEIGHT}
            className="stroke-foreground/40"
            strokeWidth={1}
          />
        )}

        <rect
          x={MARGIN.left}
          y={MARGIN.top}
          width={PLOT_WIDTH}
          height={PLOT_HEIGHT}
          fill="transparent"
          onMouseMove={handleMove}
          onMouseLeave={() => setHoverMonth(null)}
        />
      </svg>

      {hoverMonth != null && (
        <div className="bg-muted/95 absolute top-8 right-2 flex flex-wrap items-center gap-4 rounded-md border p-2 text-sm shadow-sm">
          <span className="font-medium">
            {monthsFromNowDate(hoverMonth).toLocaleDateString(undefined, {
              month: "short",
              year: "numeric",
            })}{" "}
            ({monthsToYearsLabel(hoverMonth)} from now)
          </span>
          {series.map((s) => (
            <span key={s.key} className="flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-full" style={{ backgroundColor: s.color }} />
              {formatUsdPrecise(balanceAt(s.points, hoverMonth))}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
