import { NextResponse } from "next/server";
import { z } from "zod/v4";

import { env } from "~/env";
import { issueSiteAuthToken, SITE_AUTH_COOKIE, verifySitePassword } from "~/lib/site-auth";

const bodySchema = z.object({ password: z.string() });

/**
 * Verifies the site-wide password (see `~/lib/site-auth.ts`) and, on
 * success, sets the cookie `~/proxy.ts` checks on every subsequent request.
 * The password itself is compared server-side only — never echoed back.
 */
export async function POST(req: Request) {
  const body: unknown = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  if (!verifySitePassword(parsed.data.password)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const token = issueSiteAuthToken();
  const res = NextResponse.json({ ok: true });
  if (token) {
    res.cookies.set(SITE_AUTH_COOKIE, token, {
      httpOnly: true,
      secure: env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }
  return res;
}
