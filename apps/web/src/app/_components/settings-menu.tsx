"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Button } from "@coinsorter/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@coinsorter/ui/dropdown-menu";
import { useTheme } from "@coinsorter/ui/theme";

import { useTRPC } from "~/trpc/react";
import { useSchwabStatus } from "../(app)/investments/_components/connection-status";
import { useCategoryCache } from "../(app)/_components/category-cache";
import { useEditMode } from "../(app)/_components/edit-mode-context";
import { EditModeToggle } from "../(app)/_components/edit-mode-toggle";

/**
 * Standard gear/settings glyph (Feather-icons "settings" outline). The
 * previous version had the center hole (circle at cy=15.5) and the tooth
 * ring (spanning y=2.5 to y=19.5, centered on y=11) built around two
 * different centers — 4.5px out of alignment — which is what made it look
 * broken/lopsided rather than like a gear.
 */
function GearIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width={20}
      height={20}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx={12} cy={12} r={3} />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function MenuSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 px-2 py-2">
      <DropdownMenuLabel className="p-0 text-xs">{title}</DropdownMenuLabel>
      {children}
    </div>
  );
}

/** App-wide "Edit Mode" flag (see `EditModeProvider`) — drives the Budget
 * page's Savings ⇄ Spending wiring editability and every edit-gated control
 * on Fund Exchange (drag-to-reorder, edit buttons, etc.). */
function EditModeSection() {
  const { editMode, setEditMode } = useEditMode();

  return (
    <MenuSection title="Edit Mode">
      <EditModeToggle checked={editMode} onChange={setEditMode} />
    </MenuSection>
  );
}

/** Light/dark pill toggle for the app-wide theme (see `ThemeProvider` in
 * `@coinsorter/ui/theme`) — same switch styling as `EditModeToggle` above,
 * but bound to `resolvedTheme` rather than the full light/dark/auto set:
 * flipping it always lands on an explicit light or dark. The "System"
 * option is still available via the floating `ThemeToggle` button the root
 * layout renders in the bottom-right corner. */
function ThemeSection() {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  return (
    <MenuSection title="Theme">
      <label className="flex items-center gap-2 text-sm font-medium">
        <span>{isDark ? "Dark" : "Light"}</span>
        <button
          type="button"
          role="switch"
          aria-checked={isDark}
          onClick={() => setTheme(isDark ? "light" : "dark")}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 hover:brightness-95 active:brightness-90 ${
            isDark ? "bg-primary" : "bg-muted"
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-150 ${
              isDark ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
      </label>
    </MenuSection>
  );
}

/**
 * Shared by `LocalTestingSection` below and `TopNav` (which shows a small
 * "Local Testing" badge while it's on) so both agree on one query — also
 * reused as-is by `YnabSection`/`MonthHistorySection` to read
 * `ynabAutoRefreshEnabled`/`monthHistoryMonthsBack` off the same singleton
 * `AppSettings` row, despite the name.
 */
export function useLocalTestingStatus() {
  const trpc = useTRPC();
  return useQuery(trpc.appSettings.get.queryOptions());
}

/**
 * The "Local Testing" firewall (see PLAN.md/HANDOFF.md): when on, every real
 * YNAB write path (goal targets today; any future assignment/transaction
 * write) diverts into a local-only simulation instead of actually calling
 * YNAB — see `packages/api/src/lib/local-testing.ts`. Deliberately does NOT
 * cover the `/test` page's own write buttons, which stay real regardless.
 * Same pill-switch styling as `ThemeSection` above.
 */
function LocalTestingSection() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const settings = useLocalTestingStatus();
  const update = useMutation(
    trpc.appSettings.setLocalTestingEnabled.mutationOptions({
      // Turning the toggle off also hard-deletes every previewed/reversed
      // distribution/direct-distribution/transfer/sweep row and clears the
      // simulated goal overrides (see `reverseAndDeleteLocalTestingData`) —
      // refetch everything that could have shown their local-only numbers so
      // the UI reflects the cleanup immediately instead of on next
      // navigation.
      onSuccess: () => {
        void queryClient.invalidateQueries(trpc.appSettings.get.queryFilter());
        void queryClient.invalidateQueries(trpc.distribution.categories.list.queryFilter());
        void queryClient.invalidateQueries(trpc.distribution.log.list.queryFilter());
        void queryClient.invalidateQueries(trpc.distribution.direct.list.queryFilter());
        void queryClient.invalidateQueries(trpc.transfer.history.list.queryFilter());
        void queryClient.invalidateQueries(trpc.savingsSweep.history.list.queryFilter());
      },
    }),
  );

  const enabled = settings.data?.localTestingEnabled ?? false;

  return (
    <MenuSection title="Local Testing">
      <label className="flex items-center gap-2 text-sm font-medium">
        <span>{enabled ? "On" : "Off"}</span>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          disabled={!settings.data || update.isPending}
          onClick={() => update.mutate({ enabled: !enabled })}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 hover:brightness-95 active:brightness-90 disabled:cursor-not-allowed disabled:opacity-50 ${
            enabled ? "bg-primary" : "bg-muted"
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-150 ${
              enabled ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
      </label>
      <p className="text-muted-foreground text-xs">
        Firewalls every real YNAB write (goal targets, and any future
        assignment/transaction write) to affect only CoinSorter's own local
        data — nothing reaches your real YNAB budget while this is on. Does
        not affect the /test page's own write buttons.
      </p>
    </MenuSection>
  );
}

/**
 * Hourly opportunistic categories+transactions refresh — called once per app
 * load (this section lives in the global nav, same as `PaycheckCheckSection`'s
 * own `checkIfDue`), but only actually hits YNAB the first time in the last
 * rolling hour it's due, per `refreshYnabCacheIfDue` (ynab-auto-refresh.ts),
 * gated by `AppSettings.ynabAutoRefreshEnabled` below. Deliberately excludes
 * month history — see `MonthHistorySection`'s own independent trigger.
 * `useQuery` has no `onSuccess` in this React Query version, so the "did it
 * actually refresh" side effect (invalidating every query that reads either
 * cache) is driven off the result via `useEffect` instead.
 */
function useYnabAutoRefresh() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const refreshIfDue = useQuery(trpc.ynab.refreshIfDue.queryOptions());

  useEffect(() => {
    if (!refreshIfDue.data?.refreshed) return;
    void queryClient.invalidateQueries(trpc.distribution.categories.list.queryFilter());
    void queryClient.invalidateQueries(trpc.ynab.transactions.list.queryFilter());
    void queryClient.invalidateQueries(trpc.fundExchange.board.get.queryFilter());
    void queryClient.invalidateQueries(trpc.ynab.usage.queryFilter());
  }, [refreshIfDue.data, queryClient, trpc]);
}

/**
 * Single "Refresh" for the categories + transactions caches — powers Budget
 * (including its Funds ⇄ Spending wiring and its Budget Targets averages),
 * Exchange, Distribution's splitting, and the Transactions page, all of which
 * just read cached data now. Combined into one control/button since they're
 * both "pull fresh data from YNAB" and firing them separately just meant more
 * clicks for the same result. Month history is deliberately NOT part of this
 * button — see `MonthHistorySection` below, triggered independently since
 * it's needed far less often. Also runs the hourly opportunistic auto-refresh
 * (see `useYnabAutoRefresh` above) — manual refreshing here always still
 * works regardless of that toggle.
 */
function YnabSection() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  useYnabAutoRefresh();

  const { categories, refresh: refreshCategories } = useCategoryCache();
  const appSettings = useLocalTestingStatus();
  const setAutoRefresh = useMutation(
    trpc.appSettings.setYnabAutoRefreshEnabled.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(trpc.appSettings.get.queryFilter()),
    }),
  );

  const transactions = useQuery(trpc.ynab.transactions.list.queryOptions());
  const refreshTransactions = useMutation(
    trpc.ynab.transactions.refresh.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries(trpc.ynab.transactions.list.queryFilter());
        void queryClient.invalidateQueries(trpc.ynab.usage.queryFilter());
      },
    }),
  );

  const isPending = refreshCategories.isPending || refreshTransactions.isPending;

  const errors = [refreshCategories.error, refreshTransactions.error].filter(
    (e) => e != null,
  );

  return (
    <MenuSection title="YNAB">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          onClick={() => {
            refreshCategories.mutate();
            refreshTransactions.mutate();
          }}
          disabled={isPending}
        >
          {isPending ? "Refreshing…" : "Refresh"}
        </Button>
      </div>
      <label className="flex items-center gap-1.5 text-xs">
        <input
          type="checkbox"
          checked={appSettings.data?.ynabAutoRefreshEnabled ?? true}
          disabled={!appSettings.data || setAutoRefresh.isPending}
          onChange={(e) => setAutoRefresh.mutate({ enabled: e.target.checked })}
        />
        Auto-refresh categories &amp; transactions hourly
      </label>
      <p className="text-muted-foreground text-xs">
        Categories:{" "}
        {categories.data
          ? `updated ${new Date(categories.data.fetchedAt).toLocaleString()}`
          : "no cached data yet"}
      </p>
      <p className="text-muted-foreground text-xs">
        Transactions:{" "}
        {transactions.data
          ? `updated ${new Date(transactions.data.fetchedAt).toLocaleString()}`
          : "no cached data yet"}
      </p>
      {errors.map((error, i) => (
        <p key={i} className="text-destructive text-xs">
          {error.message}
        </p>
      ))}
    </MenuSection>
  );
}

/**
 * Month history's own independent "Refresh" — deliberately separate from
 * `YnabSection`'s combined button and its hourly auto-refresh above, since
 * this data (the plan's full month history before the current one — the
 * categories cache already covers the current month live) is needed far less
 * often. Feeds the home page's Avg columns.
 */
function MonthHistorySection() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const monthHistory = useQuery(trpc.ynab.monthHistory.list.queryOptions());
  const refreshMonthHistory = useMutation(
    trpc.ynab.monthHistory.refresh.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries(trpc.ynab.monthHistory.list.queryFilter());
        void queryClient.invalidateQueries(trpc.ynab.usage.queryFilter());
      },
    }),
  );

  return (
    <MenuSection title="Month History (experiment)">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          onClick={() => refreshMonthHistory.mutate()}
          disabled={refreshMonthHistory.isPending}
        >
          {refreshMonthHistory.isPending ? "Refreshing…" : "Refresh"}
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">
        {monthHistory.data
          ? `updated ${new Date(monthHistory.data.fetchedAt).toLocaleString()} (${monthHistory.data.months.length} months)`
          : "no cached data yet"}
      </p>
      {refreshMonthHistory.error && (
        <p className="text-destructive text-xs">{refreshMonthHistory.error.message}</p>
      )}
    </MenuSection>
  );
}

/** "Check Rules" + the automatic-check schedule — powers the Distribution (/distribution) page's rule/match lists via shared query-client invalidation. */
function PaycheckCheckSection() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  // Opportunistic check-if-due — now runs once per app load (nav is global),
  // same "only actually hits YNAB if due" behavior as before. See HANDOFF.md.
  useQuery(trpc.paycheck.checkIfDue.queryOptions());

  const settings = useQuery(trpc.paycheck.settings.get.queryOptions());
  const updateSettings = useMutation(
    trpc.paycheck.settings.update.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(trpc.paycheck.settings.get.queryFilter()),
    }),
  );
  const checkNow = useMutation(
    trpc.paycheck.checkNow.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries(trpc.paycheck.matches.list.queryFilter());
        void queryClient.invalidateQueries(trpc.ynab.usage.queryFilter());
      },
    }),
  );

  return (
    <MenuSection title="Paycheck Rules">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => checkNow.mutate()} disabled={checkNow.isPending}>
          {checkNow.isPending ? "Checking …" : "Check Rules"}
        </Button>
      </div>
      {checkNow.data && (
        <p className="text-muted-foreground text-xs">
          {checkNow.data.ranChecks
            ? `Checked ${checkNow.data.rulesChecked} rule(s), found ${checkNow.data.newMatches} new match(es).`
            : checkNow.data.reason}
        </p>
      )}
      {settings.data && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs">
            <input
              type="checkbox"
              checked={settings.data.automaticEnabled}
              onChange={(e) => updateSettings.mutate({ automaticEnabled: e.target.checked })}
            />
            Automatic check
          </label>
          <select
            className="border-input rounded-md border bg-transparent px-1.5 py-1 text-xs"
            value={settings.data.frequencyMinutes}
            onChange={(e) => updateSettings.mutate({ frequencyMinutes: Number(e.target.value) })}
          >
            <option value={15}>Every 15 min</option>
            <option value={60}>Every hour</option>
            <option value={360}>Every 6 hours</option>
            <option value={1440}>Daily</option>
          </select>
        </div>
      )}
      <p className="text-muted-foreground text-xs">
        Vercel Cron guarantees only once/day on the Hobby plan — more frequent
        only while a page is open.
      </p>
    </MenuSection>
  );
}

const SCHWAB_ERROR_MESSAGES: Record<string, string> = {
  access_denied: "You declined the Schwab connection request.",
  missing_code: "Schwab didn't return an authorization code — try connecting again.",
  token_exchange_failed:
    "Schwab rejected the token exchange — double-check SCHWAB_CLIENT_ID / SCHWAB_CLIENT_SECRET / SCHWAB_REDIRECT_URI and try again.",
};

/** Reads the one-time `?schwab_connected=1` / `?schwab_error=...` params the OAuth callback route redirects back with (always to `/investments`), then scrubs them from the URL. */
function useSchwabCallbackBanner() {
  const [banner, setBanner] = useState<{ connected: boolean; error: string | null } | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    const connected = url.searchParams.get("schwab_connected") === "1";
    const error = url.searchParams.get("schwab_error");
    if (!connected && !error) return;

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBanner({ connected, error });
    url.searchParams.delete("schwab_connected");
    url.searchParams.delete("schwab_error");
    window.history.replaceState({}, "", url.toString());
  }, []);

  return banner;
}

/** Schwab connect/reconnect/refresh-positions — powers the Investments page. */
function SchwabSection({ onBanner }: { onBanner: (hasBanner: boolean) => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const status = useSchwabStatus();
  const banner = useSchwabCallbackBanner();

  useEffect(() => {
    if (banner) onBanner(true);
    // Only fires once per mount, when the callback params first resolve.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [banner]);

  const refresh = useMutation(
    trpc.investments.refresh.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries(trpc.investments.portfolio.queryFilter());
        void queryClient.invalidateQueries(trpc.investments.status.queryFilter());
      },
    }),
  );

  return (
    <MenuSection title="Schwab">
      {banner?.connected && (
        <p className="rounded-md bg-green-600/10 p-2 text-xs text-green-600">
          Schwab connected. Click "Refresh positions" below to pull your portfolio.
        </p>
      )}
      {banner?.error && (
        <p className="text-destructive bg-destructive/10 rounded-md p-2 text-xs">
          {SCHWAB_ERROR_MESSAGES[banner.error] ?? `Schwab connection failed (${banner.error}).`}
        </p>
      )}

      {!status.data ? (
        <p className="text-muted-foreground text-xs">Checking Schwab connection…</p>
      ) : !status.data.configured ? (
        <p className="text-muted-foreground text-xs">
          Not configured — set SCHWAB_CLIENT_ID / SCHWAB_CLIENT_SECRET / SCHWAB_REDIRECT_URI.
          See HANDOFF.md.
        </p>
      ) : !status.data.connected ? (
        <div className="flex flex-col gap-2">
          <Button size="sm" asChild>
            <a href={status.data.authorizeUrl ?? "#"} target="_blank" rel="noopener noreferrer">
              Connect Schwab
            </a>
          </Button>
          <p className="text-muted-foreground text-xs">
            Redirects to Schwab to approve read access to your account data.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => refresh.mutate()} disabled={refresh.isPending}>
              {refresh.isPending ? "Refreshing…" : "Refresh positions"}
            </Button>
            {status.data.authorizeUrl && (
              <Button size="sm" variant="outline" asChild>
                <a href={status.data.authorizeUrl} target="_blank" rel="noopener noreferrer">
                  Reconnect
                </a>
              </Button>
            )}
          </div>
          <p className="text-muted-foreground text-xs">
            {status.data.authorizeUrl ? (
              <>
                Connected — reconnect required by{" "}
                {status.data.refreshTokenExpiresAt
                  ? new Date(status.data.refreshTokenExpiresAt).toLocaleString()
                  : "unknown"}
                .
              </>
            ) : (
              "Connected (demo data)."
            )}
          </p>
        </div>
      )}
      {refresh.error && (
        <p className="text-destructive text-xs">{refresh.error.message}</p>
      )}
    </MenuSection>
  );
}

/**
 * Rolling-hour YNAB call count (`ynab.usage` — see its own doc comment),
 * shown once at the top of the menu rather than tucked under any one
 * section's button, since every trigger in this menu (manual refreshes, the
 * hourly opportunistic auto-refresh, Month History, Check Rules) draws down
 * the same shared 200/hour cap regardless of which one you actually click.
 */
function YnabUsageIndicator() {
  const trpc = useTRPC();
  const usage = useQuery(trpc.ynab.usage.queryOptions());
  if (!usage.data) return null;

  return (
    <div className="flex items-center justify-between px-2 pt-2 pb-1 text-xs">
      <span className="text-muted-foreground">YNAB calls (rolling hour)</span>
      <span
        className={
          usage.data.count >= 180
            ? "text-destructive font-semibold"
            : "text-muted-foreground font-semibold"
        }
      >
        {usage.data.count} / {usage.data.limit}
      </span>
    </div>
  );
}

/**
 * Nav-level flyout housing every cache-refresh / connect action that used to
 * live on individual pages: YNAB categories + transactions refresh, the
 * paycheck "Check Rules" control, and Schwab connect/reconnect. Pages now
 * only read cached data (via the same hooks/queries) and point users here
 * to refresh it — see HANDOFF.md.
 */
export function SettingsMenu() {
  const [open, setOpen] = useState(false);

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Settings"
          className="hover:bg-accent text-muted-foreground hover:text-foreground rounded-md p-2 transition-colors"
        >
          <GearIcon />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[85vh] w-80 overflow-y-auto">
        <YnabUsageIndicator />
        <DropdownMenuSeparator />
        <EditModeSection />
        <DropdownMenuSeparator />
        <ThemeSection />
        <DropdownMenuSeparator />
        <LocalTestingSection />
        <DropdownMenuSeparator />
        <YnabSection />
        <DropdownMenuSeparator />
        <MonthHistorySection />
        <DropdownMenuSeparator />
        <PaycheckCheckSection />
        <DropdownMenuSeparator />
        <SchwabSection onBanner={() => setOpen(true)} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
