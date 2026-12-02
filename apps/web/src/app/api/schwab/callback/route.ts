import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { completeSchwabAuthorization, isDemoMode } from "@coinsorter/api";

/**
 * Step 2-3 of the OAuth flow (see `@coinsorter/schwab-client`): Schwab
 * redirects the user's browser here after they approve access, with either
 * `?code=...` or `?error=...`. This must be the exact URL registered as the
 * app's redirect URI in the Schwab developer portal, and must match
 * `SCHWAB_REDIRECT_URI` exactly.
 */
export async function GET(req: NextRequest) {
  if (isDemoMode()) return new NextResponse(null, { status: 404 });

  const { searchParams, origin } = req.nextUrl;
  const investmentsUrl = new URL("/investments", origin);

  const error = searchParams.get("error");
  if (error) {
    investmentsUrl.searchParams.set("schwab_error", error);
    return NextResponse.redirect(investmentsUrl);
  }

  const code = searchParams.get("code");
  if (!code) {
    investmentsUrl.searchParams.set("schwab_error", "missing_code");
    return NextResponse.redirect(investmentsUrl);
  }

  try {
    await completeSchwabAuthorization(code);
    investmentsUrl.searchParams.set("schwab_connected", "1");
  } catch (err) {
    console.error("Schwab OAuth callback failed", err);
    investmentsUrl.searchParams.set("schwab_error", "token_exchange_failed");
  }

  return NextResponse.redirect(investmentsUrl);
}
