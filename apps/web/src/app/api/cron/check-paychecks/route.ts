import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { ensureCheckSettings, isDemoMode, runPaycheckCheck } from "@coinsorter/api";

import { env } from "~/env";

/**
 * Daily Vercel Cron backstop for the hybrid automatic-check system (see
 * HANDOFF.md). This is the once/day guarantee that still runs even if the
 * user never opens the app — the opportunistic in-app check (see
 * `paycheck.checkIfDue`) is what makes automatic checking feel more frequent
 * than daily, bounded by actual app visits.
 */
export async function GET(req: NextRequest) {
  if (isDemoMode()) return NextResponse.json({ demo: true });

  const cronSecret = env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = req.headers.get("authorization");
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const settings = await ensureCheckSettings();
  if (!settings.automaticEnabled) {
    return NextResponse.json({ ranChecks: false, reason: "automatic checking disabled" });
  }

  const result = await runPaycheckCheck({ triggeredBy: "automatic" });
  return NextResponse.json(result);
}
