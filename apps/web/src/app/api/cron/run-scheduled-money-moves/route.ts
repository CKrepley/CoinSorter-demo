import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { isDemoMode, runScheduledMoneyMoves } from "@coinsorter/api";

import { env } from "~/env";

/**
 * Daily Vercel Cron for the two automatic money-move engines — Sweep Budgets,
 * then Funds Day Transfer — see `runScheduledMoneyMoves`.
 * Each engine's own Enabled toggle (the same one on the Distribution page)
 * and cadence/day config gate whether anything actually happens; this
 * route itself has no gating of its own beyond the `CRON_SECRET` check,
 * mirroring `check-paychecks`'s own daily-backstop shape.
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

  const result = await runScheduledMoneyMoves();
  return NextResponse.json(result);
}
