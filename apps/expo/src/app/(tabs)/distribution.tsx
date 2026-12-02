import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";

import type { RouterOutputs } from "@coinsorter/api";

import {
  CARD_CLASSNAME,
  EmptyState,
  ErrorState,
  formatMilliunits,
  RowsSkeleton,
  ScreenContainer,
} from "~/components/section-chrome";
import { trpc } from "~/utils/api";

type DistributionEntry = RouterOutputs["distribution"]["log"]["list"][number];
type TransferEntry = RouterOutputs["transfer"]["history"]["list"][number];
type SweepEntry = RouterOutputs["savingsSweep"]["history"]["list"][number];

interface Split {
  key: string;
  label: string;
  before: number | null;
  amount: number;
  after: number | null;
}

/** A bucket of `Split`s under a shared header — a YNAB category group for a
 * Distribution entry, or left unlabeled for Transfer/Sweep (a single flat
 * list of pairs, no natural grouping) — mirrors the web version's
 * `LogSplitSection`. */
interface Section {
  key: string;
  label?: string;
  splits: Split[];
}

function statusLabel(status: string): string {
  if (status === "previewed") return "Previewed (simulated)";
  if (status === "applying") return "Applying…";
  if (status === "applied") return "Applied";
  if (status === "failed") return "Failed";
  if (status === "reversed") return "Reversed";
  if (status === "reverse_failed") return "Reverse failed";
  return status;
}

/** Mirrors `statusColor` in the web dashboard's `log-entry-card.tsx`. */
function statusColorClassName(status: string): string {
  if (status === "previewed") return "text-amber-600";
  if (status === "applied") return "text-green-600";
  if (status === "failed" || status === "reverse_failed")
    return "text-destructive";
  return "text-muted-foreground";
}

function formatOrDash(value: number | null): string {
  return value == null ? "—" : formatMilliunits(value);
}

function sectionTotals(splits: Split[]): {
  before: number | null;
  amount: number;
  after: number | null;
} {
  let before = 0;
  let after = 0;
  let hasNull = false;
  for (const s of splits) {
    if (s.before == null || s.after == null) {
      hasNull = true;
      continue;
    }
    before += s.before;
    after += s.after;
  }
  const amount = splits.reduce((sum, s) => sum + s.amount, 0);
  return {
    before: hasNull ? null : before,
    amount,
    after: hasNull ? null : after,
  };
}

/** Groups splits by category group, alphabetized both within and across
 * groups — same bucketing as the web Distribution Log's `groupSplits`. */
function groupDistributionSplits(entry: DistributionEntry): Section[] {
  const byGroup = new Map<string, Split[]>();
  for (const s of entry.splits) {
    const group = byGroup.get(s.categoryGroupName) ?? [];
    group.push({
      key: s.ynabCategoryId,
      label: s.categoryNameSnapshot,
      before: s.balanceBeforeMilliunits,
      amount: s.amountMilliunits,
      after: s.balanceAfterMilliunits,
    });
    byGroup.set(s.categoryGroupName, group);
  }
  return [...byGroup.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([label, splits]) => ({
      key: label,
      label,
      splits: [...splits].sort((a, b) => a.label.localeCompare(b.label)),
    }));
}

/** One right-aligned figure in the Before/Amount/New Balance strip — same
 * three columns as the web version's `log-entry-card.tsx`, minus its column
 * labels (there's no header row to hang them on at phone width). */
function AmountCell({
  value,
  tone,
}: {
  value: string;
  tone: "before" | "amount" | "after";
}) {
  const toneClassName =
    tone === "before"
      ? "text-muted-foreground"
      : tone === "amount"
        ? "text-primary"
        : "text-green-600";
  return (
    // Width on the wrapping View, not the Text — see the matching comment
    // on `Stat` in categories-panel.tsx: a Text with both a numeric `style`
    // and a color-bearing `className` drops the className color here.
    <View style={{ width: 62 }}>
      <Text
        className={`text-right text-xs font-medium tabular-nums ${toneClassName}`}
        numberOfLines={1}
      >
        {value}
      </Text>
    </View>
  );
}

function SplitRow({ split }: { split: Split }) {
  return (
    <View className="flex-row items-center gap-2">
      <Text className="text-foreground flex-1 text-xs" numberOfLines={1}>
        {split.label}
      </Text>
      <AmountCell value={formatOrDash(split.before)} tone="before" />
      <AmountCell value={formatMilliunits(split.amount)} tone="amount" />
      <AmountCell value={formatOrDash(split.after)} tone="after" />
    </View>
  );
}

/**
 * One logged entry — a Distribution (rule or direct), a Funds Day Transfer
 * move, or a Sweep Budgets preview. All 3 render through this one card, same
 * as the web version's shared `LogEntryCard`: a single-row header (title +
 * timestamp stacked on the left, status + amount on the right), collapsed by
 * default — tapping anywhere on the card reveals the Before/Amount/New
 * Balance columns underneath. Read-only — no reverse/delete here, per this
 * tab's own scope (history only, never wiring or triggers).
 */
function LogEntryCard({
  title,
  timestamp,
  totalAmountMilliunits,
  status,
  failureReason,
  sections,
  splitsCount,
  splitsNounSingular = "category",
  splitsNounPlural = "categories",
}: {
  title: string;
  timestamp: Date;
  totalAmountMilliunits: number;
  status: string;
  failureReason?: string | null;
  sections: Section[];
  splitsCount: number;
  splitsNounSingular?: string;
  splitsNounPlural?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Pressable onPress={() => setOpen((v) => !v)} className={CARD_CLASSNAME}>
      <View className="flex-row items-center gap-2">
        <View className="flex-1">
          <Text className="text-foreground font-semibold" numberOfLines={1}>
            {title}
          </Text>
          <View className="flex-row items-center gap-1">
            <Text className="text-muted-foreground text-xs" numberOfLines={1}>
              {timestamp.toLocaleString(undefined, {
                dateStyle: "medium",
                timeStyle: "short",
              })}{" "}
              ·
            </Text>
            <Text
              className={`text-xs ${statusColorClassName(status)}`}
              numberOfLines={1}
            >
              {statusLabel(status)}
            </Text>
          </View>
        </View>
        <Text
          className="text-foreground text-sm font-semibold"
          numberOfLines={1}
        >
          {formatMilliunits(totalAmountMilliunits)}
        </Text>
      </View>

      {failureReason && (
        <Text className="text-destructive text-xs">{failureReason}</Text>
      )}

      <View className="flex-row items-center gap-1.5">
        <Text className="text-muted-foreground w-3 text-[10px]">
          {open ? "▾" : "▸"}
        </Text>
        <Text className="text-muted-foreground text-xs font-medium">
          {splitsCount}{" "}
          {splitsCount === 1 ? splitsNounSingular : splitsNounPlural}
        </Text>
      </View>

      {open && (
        <View className="border-border gap-3 border-t pt-2 pl-4">
          {sections.map((section) => {
            const totals = sectionTotals(section.splits);
            return (
              <View key={section.key} className="gap-1">
                {section.label && (
                  <View className="flex-row items-center gap-2">
                    <Text
                      className="text-foreground flex-1 text-xs font-semibold"
                      numberOfLines={1}
                    >
                      {section.label}
                    </Text>
                    <AmountCell
                      value={formatOrDash(totals.before)}
                      tone="before"
                    />
                    <AmountCell
                      value={formatMilliunits(totals.amount)}
                      tone="amount"
                    />
                    <AmountCell
                      value={formatOrDash(totals.after)}
                      tone="after"
                    />
                  </View>
                )}
                <View
                  className={`gap-1 ${section.label ? "border-border border-l pl-3" : ""}`}
                >
                  {section.splits.map((split) => (
                    <SplitRow key={split.key} split={split} />
                  ))}
                </View>
              </View>
            );
          })}
        </View>
      )}
    </Pressable>
  );
}

/** Hour (UTC) the Vercel cron that runs the Transfer moves + Sweep Budgets
 * fires — mirrors `run-scheduled-money-moves` at "0 14 * * *" in
 * vercel.json. */
const MONEY_MOVES_CRON_HOUR_UTC = 14;

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen
    ? "th"
    : (["th", "st", "nd", "rd"][n % 10 <= 3 ? n % 10 : 0] ?? "th");
  return `${n}${suffix}`;
}

/** The next moment (strictly after now) a daily cron at `hourUtc:00` UTC will
 * fire on a day `matches` accepts. The crons themselves decide "is it due
 * today" using the server's (UTC) clock, so this walks UTC days too. */
function nextCronRun(
  hourUtc: number,
  matches: (candidate: Date) => boolean,
): Date | null {
  const now = new Date();
  for (let i = 0; i < 400; i++) {
    const candidate = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate() + i,
        hourUtc,
        0,
      ),
    );
    if (candidate.getTime() <= now.getTime()) continue;
    if (matches(candidate)) return candidate;
  }
  return null;
}

/** Next automated run for a weekly/monthly schedule; null when the schedule
 * isn't one the cron automates (biweekly, or a missing day). */
function nextScheduledRun(
  hourUtc: number,
  cadence: string,
  dayOfWeek: number | null,
  dayOfMonth: number | null,
  secondDayOfMonth: number | null = null,
): Date | null {
  if (cadence === "weekly" && dayOfWeek != null)
    return nextCronRun(hourUtc, (d) => d.getUTCDay() === dayOfWeek);
  if (cadence === "monthly" && (dayOfMonth ?? secondDayOfMonth) != null)
    return nextCronRun(
      hourUtc,
      (d) =>
        d.getUTCDate() === dayOfMonth || d.getUTCDate() === secondDayOfMonth,
    );
  return null;
}

function scheduleLabel(
  cadence: string,
  dayOfWeek: number | null,
  dayOfMonth: number | null,
  secondDayOfMonth: number | null = null,
): string {
  if (cadence === "weekly" || cadence === "biweekly") {
    const label = cadence === "weekly" ? "Weekly" : "Biweekly";
    return `${label} · ${dayOfWeek != null ? WEEKDAY_NAMES[dayOfWeek] : "—"}`;
  }
  const days = [
    ...new Set(
      [dayOfMonth, secondDayOfMonth].filter((day): day is number => day != null),
    ),
  ].sort((a, b) => a - b);
  return `Monthly · ${days.length > 0 ? days.map(ordinal).join(" & ") : "—"}`;
}

function formatRun(date: Date, dateOnly = false): string {
  return date.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(dateOnly ? {} : { hour: "numeric", minute: "2-digit" }),
  });
}

/** The next calendar date (today counts) that lands on `day` of a month,
 * clamped to the month's last day for short months (e.g. the 30th in
 * February → Feb 28). A paycheck rule's `days` are dates, not cron runs, so
 * this is a plain local date with no time of day. */
function nextMonthlyDate(day: number): Date {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let offset = 0; ; offset++) {
    const lastDay = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0).getDate();
    const candidate = new Date(
      now.getFullYear(),
      now.getMonth() + offset,
      Math.min(day, lastDay),
    );
    if (candidate.getTime() >= startOfToday.getTime()) return candidate;
  }
}

function isToday(date: Date): boolean {
  const now = new Date();
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

interface UpcomingJob {
  key: string;
  name: string;
  detail?: string;
  when: Date | null;
  /** True for jobs tied to a calendar date (a paycheck day) rather than a
   * cron time — shown without a time of day. */
  dateOnly?: boolean;
}

/** Card at the top of each log section: what's coming up that feeds that
 * log and when (in your local time). Read-only, like the rest of this tab —
 * no schedule editing here. */
function UpcomingJobs({
  loading,
  error,
  jobs,
  emptyMessage,
}: {
  loading: boolean;
  error: boolean;
  jobs: UpcomingJob[];
  emptyMessage: string;
}) {
  return (
    <View className={CARD_CLASSNAME}>
      <Text className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
        Upcoming
      </Text>
      {loading ? (
        <RowsSkeleton rows={1} />
      ) : error ? (
        <Text className="text-muted-foreground text-sm">
          Couldn't load the schedule.
        </Text>
      ) : jobs.length === 0 ? (
        <Text className="text-muted-foreground text-sm">{emptyMessage}</Text>
      ) : (
        jobs.map((job) => (
          <View key={job.key} className="flex-row items-center gap-2">
            <View className="flex-1">
              <Text
                className="text-foreground text-sm font-semibold"
                numberOfLines={1}
              >
                {job.name}
              </Text>
              {job.detail && (
                <Text
                  className="text-muted-foreground text-xs"
                  numberOfLines={1}
                >
                  {job.detail}
                </Text>
              )}
            </View>
            <Text className="text-primary text-sm font-medium">
              {job.when
                ? `${formatRun(job.when, job.dateOnly)}${
                    job.dateOnly && isToday(job.when) ? " (today)" : ""
                  }`
                : "Not scheduled"}
            </Text>
          </View>
        ))
      )}
    </View>
  );
}

function DistributionLogSection() {
  const log = useQuery(trpc.distribution.log.list.queryOptions());
  const paycheckRules = useQuery(trpc.paycheck.rules.list.queryOptions());
  // Distributions come from paychecks, so what's coming up is each active
  // paycheck rule's own expected pay dates (its `datePattern.days`, e.g. the
  // 15th and 30th) — not the daily check that goes looking for them. One row
  // per date, soonest first.
  const jobs: UpcomingJob[] = (paycheckRules.data ?? [])
    .filter((rule) => rule.isActive)
    .flatMap((rule) =>
      rule.datePattern.days.map((day) => ({
        key: `${rule.id}-${day}`,
        name: rule.name,
        detail: `Monthly · ${ordinal(day)}`,
        when: nextMonthlyDate(day),
        dateOnly: true,
      })),
    )
    .sort((a, b) => a.when.getTime() - b.when.getTime());
  return (
    <View className="gap-3">
      <Text className="text-foreground text-lg font-bold">
        Distribution Log
      </Text>
      <UpcomingJobs
        loading={paycheckRules.isLoading}
        error={paycheckRules.isError}
        jobs={jobs}
        emptyMessage="No active paycheck rules."
      />
      {log.isLoading ? (
        <RowsSkeleton rows={4} />
      ) : log.isError ? (
        <ErrorState onRetry={() => void log.refetch()} />
      ) : !log.data || log.data.length === 0 ? (
        <EmptyState message="No distributions logged yet." />
      ) : (
        log.data.map((entry) => (
          <LogEntryCard
            key={`${entry.source}-${entry.id}`}
            title={entry.title}
            timestamp={new Date(entry.createdAt)}
            totalAmountMilliunits={entry.totalAmountMilliunits}
            status={entry.status}
            failureReason={entry.failureReason}
            splitsCount={entry.splits.length}
            sections={groupDistributionSplits(entry)}
          />
        ))
      )}
    </View>
  );
}

function TransferLogSection() {
  const history = useQuery(trpc.transfer.history.list.queryOptions());
  const rules = useQuery(trpc.transfer.rules.list.queryOptions());
  // Every active Funds Day Transfer move runs on its own weekly/monthly day.
  const jobs: UpcomingJob[] = (rules.data ?? [])
    .filter((rule) => rule.active)
    .map((rule) => ({
      key: rule.id,
      name: rule.name,
      detail: scheduleLabel(rule.cadence, rule.dayOfWeek, rule.dayOfMonth),
      when: nextScheduledRun(
        MONEY_MOVES_CRON_HOUR_UTC,
        rule.cadence,
        rule.dayOfWeek,
        rule.dayOfMonth,
      ),
    }));
  return (
    <View className="gap-3">
      <Text className="text-foreground text-lg font-bold">Transfer Log</Text>
      <UpcomingJobs
        loading={rules.isLoading}
        error={rules.isError}
        jobs={jobs}
        emptyMessage="No active transfer moves are scheduled."
      />
      {history.isLoading ? (
        <RowsSkeleton rows={4} />
      ) : history.isError ? (
        <ErrorState onRetry={() => void history.refetch()} />
      ) : !history.data || history.data.length === 0 ? (
        <EmptyState message="No transfer moves logged yet." />
      ) : (
        history.data.map((row: TransferEntry) => (
          <LogEntryCard
            key={row.id}
            title={row.ruleNameSnapshot}
            timestamp={new Date(row.createdAt)}
            totalAmountMilliunits={row.totalMilliunits}
            status={row.status}
            failureReason={row.failureReason}
            splitsCount={row.splits.length}
            splitsNounSingular="wire"
            splitsNounPlural="wires"
            sections={[
              {
                key: "all",
                splits: row.splits.map((s) => ({
                  key: s.spendingCategoryId,
                  label: `${s.fundsCategoryName} → ${s.spendingCategoryName}`,
                  before: s.balanceBeforeMilliunits,
                  amount: s.amountMilliunits,
                  after: s.balanceAfterMilliunits,
                })),
              },
            ]}
          />
        ))
      )}
    </View>
  );
}

function SweepLogSection() {
  const history = useQuery(trpc.savingsSweep.history.list.queryOptions());
  const settings = useQuery(trpc.savingsSweep.settings.get.queryOptions());
  // Sweep Budgets is automated only when enabled AND weekly/monthly — the
  // cron never runs "biweekly" (there's no anchor date to know which week is
  // "on"), so that case is explained instead of shown as an upcoming run.
  const sweep = settings.data;
  const sweepRun = sweep
    ? nextScheduledRun(
        MONEY_MOVES_CRON_HOUR_UTC,
        sweep.cadence,
        sweep.dayOfWeek,
        sweep.dayOfMonth,
        sweep.secondDayOfMonth,
      )
    : null;
  const jobs: UpcomingJob[] =
    sweep?.enabled && sweepRun
      ? [
          {
            key: "sweep-budgets",
            name: "Sweep Budgets",
            detail: scheduleLabel(
              sweep.cadence,
              sweep.dayOfWeek,
              sweep.dayOfMonth,
              sweep.secondDayOfMonth,
            ),
            when: sweepRun,
          },
        ]
      : [];
  const sweepEmptyMessage = !sweep?.enabled
    ? "Sweep Budgets isn't automated (it's turned off)."
    : sweep.cadence === "biweekly"
      ? "Biweekly sweeps aren't automated — run them manually."
      : "Sweep Budgets has no day configured.";
  return (
    <View className="gap-3">
      <Text className="text-foreground text-lg font-bold">Sweep Log</Text>
      <UpcomingJobs
        loading={settings.isLoading}
        error={settings.isError}
        jobs={jobs}
        emptyMessage={sweepEmptyMessage}
      />
      {history.isLoading ? (
        <RowsSkeleton rows={4} />
      ) : history.isError ? (
        <ErrorState onRetry={() => void history.refetch()} />
      ) : !history.data || history.data.length === 0 ? (
        <EmptyState message="No sweeps logged yet." />
      ) : (
        history.data.map((row: SweepEntry) => (
          <LogEntryCard
            key={row.id}
            title="Sweep Budgets"
            timestamp={new Date(row.createdAt)}
            totalAmountMilliunits={row.totalMilliunits}
            status={row.status}
            failureReason={row.failureReason}
            splitsCount={row.splits.length}
            sections={[
              {
                key: "all",
                splits: row.splits.map((s) => ({
                  key: s.spendingCategoryId,
                  label: `${s.spendingCategoryName} → ${s.savingsCategoryName}`,
                  before: s.balanceBeforeMilliunits,
                  amount: s.amountMilliunits,
                  after: s.balanceAfterMilliunits,
                })),
              },
            ]}
          />
        ))
      )}
    </View>
  );
}

/**
 * Read-only mirror of the web Distribution page's three logs — Distribution
 * (`_components/distribution-log.tsx`), Transfer (`transfer-section.tsx`),
 * and Sweep (`sweep-section.tsx`) — same card design (collapsed by default,
 * single-row header, Before/Amount/New Balance columns once expanded).
 * Deliberately narrower than the web page — no rule wiring, no
 * trigger/reverse/delete actions; this tab is history only, per
 * PLAN.md/HANDOFF.md.
 */
export default function DistributionScreen() {
  return (
    <ScreenContainer>
      <ScrollView contentContainerClassName="gap-6 p-4">
        <Text className="text-foreground text-2xl font-bold">Distribution</Text>
        <DistributionLogSection />
        <TransferLogSection />
        <SweepLogSection />
      </ScrollView>
    </ScreenContainer>
  );
}
