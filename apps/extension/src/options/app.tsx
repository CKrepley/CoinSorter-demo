import { useEffect, useState } from "react";

import {
  DEFAULT_API_URL,
  getApiUrl,
  hasHostAccess,
  LOCAL_API_URL,
  normalizeApiUrl,
  requestHostAccess,
  setApiUrl,
} from "~/lib/settings";
import { createClient, NotLoggedInError } from "~/lib/trpc";

type Status =
  | { kind: "idle" }
  | { kind: "ok"; message: string }
  | { kind: "error"; message: string; loginUrl?: string };

export function App() {
  const [url, setUrl] = useState(DEFAULT_API_URL);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getApiUrl().then(setUrl);
  }, []);

  async function save() {
    setBusy(true);
    try {
      const origin = normalizeApiUrl(url);
      // Keeps the click's user gesture alive: the permission prompt has to be the first await.
      if (!(await hasHostAccess(origin)) && !(await requestHostAccess(origin))) {
        setStatus({ kind: "error", message: `Permission to reach ${origin} was declined.` });
        return;
      }
      setUrl(origin);

      const client = createClient(origin);
      const [groups, categories] = await Promise.all([
        client.fundExchange.groups.list.query(),
        client.fundExchange.categories.list.query(),
      ]);
      // Only persisted once it works, so a mistyped URL can't stay stuck as the setting.
      await setApiUrl(origin);
      setStatus({
        kind: "ok",
        message: `Connected — ${groups.length} groups, ${categories.length} categories.`,
      });
    } catch (err) {
      if (err instanceof NotLoggedInError) {
        setStatus({ kind: "error", message: err.message, loginUrl: `${err.siteUrl}/login` });
      } else {
        setStatus({
          kind: "error",
          message: err instanceof Error ? err.message : "Couldn't reach the server.",
        });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="settings">
      <header className="bar">
        <span className="logo" aria-hidden="true">
          C
        </span>
        <h1>CoinSorter Quick Add</h1>
      </header>
      <section className="card">
        <div className="field">
          <label htmlFor="api-url">CoinSorter URL</label>
          <input
            id="api-url"
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={DEFAULT_API_URL}
          />
        </div>
        <p className="hint">
          Defaults to the live site. For local dev (<code>pnpm dev</code>) use {LOCAL_API_URL}.
        </p>
        <button className="btn" onClick={() => void save()} disabled={busy}>
          {busy ? "Testing…" : "Save & test connection"}
        </button>
        {status.kind === "ok" && (
          <p role="status" className="msg ok">
            {status.message}
          </p>
        )}
        {status.kind === "error" && (
          <p role="alert" className="msg error">
            {status.message}{" "}
            {status.loginUrl && (
              <a href={status.loginUrl} target="_blank" rel="noreferrer">
                Open login page
              </a>
            )}
          </p>
        )}
      </section>
    </main>
  );
}
