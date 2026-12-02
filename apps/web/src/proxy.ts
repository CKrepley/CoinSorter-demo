import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { isSiteAuthConfigured, isValidSiteAuthToken, SITE_AUTH_COOKIE } from "~/lib/site-auth";

/**
 * Site-wide password gate. Runs on (almost) every request — see `matcher`
 * below for the exact carve-outs. `SITE_PASSWORD` unset means this is a
 * no-op on every request (see `~/lib/site-auth.ts`), so the site behaves
 * exactly as it did before this existed.
 *
 * API routes get a plain 401 (fetch/tRPC callers, not a browser page) —
 * everything else redirects to `/login`, remembering where to send the user
 * back to via `?from=`.
 */
export function proxy(request: NextRequest) {
  if (!isSiteAuthConfigured()) return NextResponse.next();

  const token = request.cookies.get(SITE_AUTH_COOKIE)?.value;
  if (isValidSiteAuthToken(token)) return NextResponse.next();

  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("from", request.nextUrl.pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    /*
     * Everything except:
     * - /login (the login page itself — would otherwise redirect-loop)
     * - /api/site-auth (the login form's own verification endpoint)
     * - /api/cron/* (Vercel Cron; authenticated via CRON_SECRET instead,
     *   no browser/cookie involved)
     * - /api/schwab/callback (Schwab's OAuth redirect target — an external
     *   redirect from schwab.com carries no site-auth cookie)
     * - static assets / metadata files
     */
    "/((?!login|api/site-auth|api/cron|api/schwab/callback|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)",
  ],
};
