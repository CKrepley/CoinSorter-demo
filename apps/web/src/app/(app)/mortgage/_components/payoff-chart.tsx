"use client";

import { useMemo, useState } from "react";

import type { AmortizationResult } from "../_lib/amortization";
import { monthsFromNowDate, monthsToYearsLabel } from "../_lib/amortization";
import { formatUsd, formatUsdPrecise } from "../_lib/format";

// Validated via the dataviz skill's palette checker (light + dark mode,
// both pass all six checks) — categorical pair, fixed assignment: baseline
// is always blue, the speculative scenario is always green.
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
  const niceResidual =
    residual <= 1 ? 1 : residual <= 2 ? 2 : residual <= 5 ? 5 : 10;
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
      const y =
        MARGIN.top + PLOT_HEIGHT - (p.balance / maxBalance) * PLOT_HEIGHT;
      return `${i === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(" ");
}

interface Series {
  key: "baseline" | "scenario";
  label: string;
  color: string;
  result: AmortizationResult;
}

export function PayoffChart({
  baseline,
  scenario,
}: {
  baseline: AmortizationResult;
  scenario: AmortizationResult;
}) {
  const [hoverMonth, setHoverMonth] = useState<number | null>(null);

  const maxMonth = Math.max(baseline.payoffMonths, scenario.payoffMonths, 1);
  const maxBalanceRaw = Math.max(
    baseline.points[0]?.balance ?? 0,
    scenario.points[0]?.balance ?? 0,
  );
  const maxBalance = niceMax(maxBalanceRaw);

  // Pad whichever schedule finishes first with a flat tail at $0 so both
  // lines visually span the full chart instead of one stopping short.
  const scenarioPoints = useMemo(() => {
    if (scenario.payoffMonths >= maxMonth) return scenario.points;
    return [
      ...scenario.points,
      {
        month: maxMonth,
        balance: 0,
        cumulativeInterest: scenario.totalInterest,
        cumulativePmi: scenario.totalPmi,
      },
    ];
  }, [scenario, maxMonth]);
  const baselinePoints = useMemo(() => {
    if (baseline.payoffMonths >= maxMonth) return baseline.points;
    return [
      ...baseline.points,
      {
        month: maxMonth,
        balance: 0,
        cumulativeInterest: baseline.totalInterest,
        cumulativePmi: baseline.totalPmi,
      },
    ];
  }, [baseline, maxMonth]);

  const series: Series[] = [
    {
      key: "baseline",
      label: "Scheduled payment only",
      color: BASELINE_COLOR,
      result: baseline,
    },
    {
      key: "scenario",
      label: "With your changes",
      color: SCENARIO_COLOR,
      result: scenario,
    },
  ];

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * maxBalance);
  const xTickCount = Math.min(6, Math.max(2, Math.round(maxMonth / 12)));
  const xTicks = Array.from({ length: xTickCount + 1 }, (_, i) =>
    Math.round((i / xTickCount) * maxMonth),
  );

  function balanceAt(
    points: { month: number; balance: number }[],
    month: number,
  ): number {
    // Points are one-per-month already, so a direct index lookup is exact.
    return points[Math.min(month, points.length - 1)]?.balance ?? 0;
  }

  function handleMove(e: React.MouseEvent<SVGRectElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const xFrac = (e.clientX - rect.left) / rect.width;
    const month = Math.round(Math.min(1, Math.max(0, xFrac)) * maxMonth);
    setHoverMonth(month);
  }

  const hoverX =
    hoverMonth == null
      ? null
      : MARGIN.left + (hoverMonth / maxMonth) * PLOT_WIDTH;

  return (
    <div className="relative flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-4 text-sm">
        {series.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5">
            <span
              className="inline-block h-0.5 w-4 rounded-full"
              style={{ backgroundColor: s.color }}
            />
            <span className="text-muted-foreground">{s.label}</span>
          </span>
        ))}
      </div>

      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="Mortgage payoff balance over time"
        className="h-[520px] w-full"
        preserveAspectRatio="xMidYMid meet"
      >
        {/* Recessive gridlines + Y axis labels */}
        {yTicks.map((tick) => {
          const y =
            MARGIN.top + PLOT_HEIGHT - (tick / maxBalance) * PLOT_HEIGHT;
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

        {/* X axis labels (years from now) */}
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

        {/* PMI-drop markers */}
        {series.map((s) =>
          s.result.pmiDroppedAtMonth != null &&
          s.result.pmiDroppedAtMonth <= maxMonth ? (
            <line
              key={`pmi-${s.key}`}
              x1={
                MARGIN.left +
                (s.result.pmiDroppedAtMonth / maxMonth) * PLOT_WIDTH
              }
              x2={
                MARGIN.left +
                (s.result.pmiDroppedAtMonth / maxMonth) * PLOT_WIDTH
              }
              y1={MARGIN.top}
              y2={MARGIN.top + PLOT_HEIGHT}
              stroke={s.color}
              strokeWidth={1}
              strokeDasharray="3 3"
              opacity={0.5}
            />
          ) : null,
        )}

        {/* Lines */}
        <path
          d={pathFor(baselinePoints, maxMonth, maxBalance)}
          fill="none"
          stroke={BASELINE_COLOR}
          strokeWidth={2}
          strokeLinecap="round"
        />
        <path
          d={pathFor(scenarioPoints, maxMonth, maxBalance)}
          fill="none"
          stroke={SCENARIO_COLOR}
          strokeWidth={2}
          strokeLinecap="round"
        />

        {/* Hover crosshair */}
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

        {/* Hover hit area */}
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
          <span className="flex items-center gap-1.5">
            <span
              className="inline-block size-2.5 rounded-full"
              style={{ backgroundColor: BASELINE_COLOR }}
            />
            {formatUsdPrecise(balanceAt(baselinePoints, hoverMonth))}
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className="inline-block size-2.5 rounded-full"
              style={{ backgroundColor: SCENARIO_COLOR }}
            />
            {formatUsdPrecise(balanceAt(scenarioPoints, hoverMonth))}
          </span>
        </div>
      )}
    </div>
  );
}
