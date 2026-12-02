import { NextResponse } from "next/server";

import { isDemoMode } from "@coinsorter/api";

import { scrapeHtml } from "./scrape-html";

export async function GET(request: Request) {
  if (isDemoMode()) return NextResponse.json({ demo: true });

  const rawUrl = new URL(request.url).searchParams.get("url");
  if (!rawUrl) return NextResponse.json({ error: "Missing url" }, { status: 400 });

  let target: URL;
  try {
    target = new URL(rawUrl);
  } catch {
    return NextResponse.json({ error: "Invalid url" }, { status: 400 });
  }
  if (target.protocol !== "http:" && target.protocol !== "https:") {
    return NextResponse.json({ error: "Invalid url" }, { status: 400 });
  }

  try {
    const res = await fetch(target.toString(), {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; CoinSorterBot/1.0)" },
      redirect: "follow",
    });
    if (!res.ok) {
      return NextResponse.json({ error: `Fetch failed (${res.status})` }, { status: 502 });
    }
    const html = await res.text();
    return NextResponse.json(scrapeHtml(html));
  } catch {
    return NextResponse.json({ error: "Failed to fetch that URL" }, { status: 502 });
  }
}
