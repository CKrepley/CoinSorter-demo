export const DEFAULT_API_URL = "https://coinsorter.chrisk.online";
/** Local dev server (mkcert cert is issued for 127.0.0.1 only); set this under Settings to develop locally. */
export const LOCAL_API_URL = "https://127.0.0.1:3000";

/** Strips the path/trailing slash so `https://x.com/foo/` and `https://x.com` are the same setting. */
export function normalizeApiUrl(raw: string): string {
  return new URL(raw.trim()).origin;
}

export async function getApiUrl(): Promise<string> {
  const { apiUrl } = await chrome.storage.sync.get("apiUrl");
  return typeof apiUrl === "string" && apiUrl ? apiUrl : DEFAULT_API_URL;
}

export async function setApiUrl(url: string): Promise<void> {
  await chrome.storage.sync.set({ apiUrl: normalizeApiUrl(url) });
}

/** Host-permission match pattern for an origin; Chrome ignores the port. */
export function originPattern(origin: string): string {
  const { protocol, hostname } = new URL(origin);
  return `${protocol}//${hostname}/*`;
}

export function hasHostAccess(origin: string): Promise<boolean> {
  return chrome.permissions.contains({ origins: [originPattern(origin)] });
}

/** Must be called from a user gesture (e.g. a click handler). */
export function requestHostAccess(origin: string): Promise<boolean> {
  return chrome.permissions.request({ origins: [originPattern(origin)] });
}
