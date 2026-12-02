"use client";

import { useState } from "react";

import { Button } from "@coinsorter/ui/button";

/**
 * The only page `~/proxy.ts` lets through unauthenticated. Posts to
 * `/api/site-auth`, which sets the cookie the proxy checks on every other
 * request, then does a full navigation to `?from=` (or `/`) so the proxy
 * re-checks with the cookie now present instead of relying on client router
 * state.
 */
export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);

    const res = await fetch("/api/site-auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });

    if (!res.ok) {
      setPending(false);
      setError("Incorrect password.");
      return;
    }

    const dest = new URLSearchParams(window.location.search).get("from") ?? "/";
    window.location.assign(dest);
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="flex w-full max-w-sm flex-col gap-3">
        <h1 className="text-center text-xl font-bold tracking-tight">
          <span className="text-primary">Coin</span>Sorter
        </h1>
        <input
          type="password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          className="border-input rounded-md border bg-transparent px-3 py-2 text-sm"
        />
        <Button type="submit" disabled={pending || !password}>
          {pending ? "Checking…" : "Unlock"}
        </Button>
        {error && <p className="text-destructive text-center text-xs">{error}</p>}
      </form>
    </div>
  );
}
