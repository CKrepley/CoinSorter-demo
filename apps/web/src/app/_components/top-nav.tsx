"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@coinsorter/ui/dropdown-menu";

import { SettingsMenu, useLocalTestingStatus } from "./settings-menu";

const NAV_LINKS = [
  { href: "/transactions", label: "Transactions" },
  { href: "/distribution", label: "Distribution" },
  { href: "/schedule", label: "Schedule" },
  { href: "/budget", label: "Budget" },
  { href: "/reserves", label: "Reserves" },
  { href: "/investments", label: "Investments" },
  { href: "/mortgage", label: "Mortgage" },
  { href: "/exchange", label: "Exchange" },
];

/** Grouped under the "Development" dropdown (far right, past the main nav
 * links) instead of sitting in the main scrollable row — early-stage/
 * internal pages that don't need the same at-a-glance prominence as the
 * rest of the nav. Still reachable from every page, so this doesn't violate
 * the "every page goes in the nav" rule — just reorganizes how. */
const DEV_NAV_LINKS = [
  { href: "/planning", label: "Planning" },
  { href: "/test", label: "Test" },
];

function DevelopmentMenu({ pathname }: { pathname: string }) {
  const isActive = DEV_NAV_LINKS.some(
    (link) => pathname === link.href || pathname.startsWith(`${link.href}/`),
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={
            isActive
              ? "text-foreground border-primary shrink-0 border-b-2 pb-1 text-base font-semibold whitespace-nowrap"
              : "text-muted-foreground hover:text-foreground shrink-0 border-b-2 border-transparent pb-1 text-base font-medium whitespace-nowrap transition-colors"
          }
        >
          Development
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {DEV_NAV_LINKS.map((link) => (
          <DropdownMenuItem key={link.href} asChild>
            <Link href={link.href}>{link.label}</Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TopNav() {
  const pathname = usePathname();
  const localTesting = useLocalTestingStatus();

  // The login screen (the only page `~/proxy.ts` lets through
  // unauthenticated) has no nav chrome — nothing behind it to navigate to.
  if (pathname === "/login") return null;

  const guideActive = pathname === "/guide" || pathname.startsWith("/guide/");

  return (
    <nav className="bg-background/95 supports-[backdrop-filter]:bg-background/80 sticky top-0 z-40 border-b shadow-sm backdrop-blur">
      <div className="container mx-auto flex max-w-[1500px] items-center gap-10 px-4 py-4">
        <Link href="/" className="text-xl font-bold tracking-tight">
          <span className="text-primary">Coin</span>Sorter
        </Link>
        {/* `whitespace-nowrap`/`shrink-0` per link + `overflow-x-auto` on the
            row — as more pages join `NAV_LINKS` over time, the row scrolls
            horizontally instead of squeezing individual labels into an
            ugly mid-word wrap once it runs out of width. */}
        <div className="flex flex-1 items-center gap-6 overflow-x-auto">
          {NAV_LINKS.map((link) => {
            const isActive =
              pathname === link.href || pathname.startsWith(`${link.href}/`);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isActive ? "page" : undefined}
                className={
                  isActive
                    ? "text-foreground border-primary shrink-0 border-b-2 pb-1 text-base font-semibold whitespace-nowrap"
                    : "text-muted-foreground hover:text-foreground shrink-0 border-b-2 border-transparent pb-1 text-base font-medium whitespace-nowrap transition-colors"
                }
              >
                {link.label}
              </Link>
            );
          })}
        </div>
        <DevelopmentMenu pathname={pathname} />
        {/* Guide sits at the far right of the nav items, right before the
            Local Testing badge and the settings gear. */}
        <Link
          href="/guide"
          aria-current={guideActive ? "page" : undefined}
          className={
            guideActive
              ? "text-foreground border-primary shrink-0 border-b-2 pb-1 text-base font-semibold whitespace-nowrap"
              : "text-muted-foreground hover:text-foreground shrink-0 border-b-2 border-transparent pb-1 text-base font-medium whitespace-nowrap transition-colors"
          }
        >
          Guide
        </Link>
        {localTesting.data?.localTestingEnabled && (
          <span
            title="Local Testing is on — real YNAB writes are firewalled to local-only simulation."
            className="shrink-0 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-amber-600"
          >
            Local Testing
          </span>
        )}
        <SettingsMenu />
      </div>
    </nav>
  );
}
