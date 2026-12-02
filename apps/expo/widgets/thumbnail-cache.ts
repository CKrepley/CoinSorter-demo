import * as FileSystem from "expo-file-system/legacy";

/**
 * On-device copies of the item images the widget shows.
 *
 * react-native-android-widget's own `http(s)` image loading has no cache and
 * no timeout: every redraw re-opens a connection per item, downloads the
 * full-size picture and decodes it, serially, before the widget can update.
 * It can however load a `file://` path natively — so each image is fetched
 * from its URL exactly once, kept here, and every later redraw points at the
 * local copy. An item whose copy isn't there yet just shows its placeholder
 * tile until the background fetch (`cacheThumbnails`) lands and the widget is
 * redrawn.
 */

const DIR = `${FileSystem.documentDirectory}exchange-widget-thumbs/`;
const TMP_SUFFIX = ".tmp";
const FAIL_SUFFIX = ".fail";
/** A URL that failed to download is left alone this long before retrying. */
const FAIL_RETRY_MS = 6 * 60 * 60 * 1000;
const DOWNLOAD_TIMEOUT_MS = 10_000;
/** Bigger than this isn't worth decoding into a 40–260dp slot. */
const MAX_BYTES = 6 * 1024 * 1024;
const CONCURRENCY = 3;

export type ThumbUri = `file://${string}`;

/** The widget's own image fetch can't follow http→https redirects (and
 * cleartext http is blocked outright), so plain-http URLs are upgraded up
 * front. Null for anything that isn't an http(s) URL. */
function downloadableUrl(url: string): string | null {
  if (url.startsWith("https:")) return url;
  if (url.startsWith("http:")) return `https:${url.slice(5)}`;
  return null;
}

/** Two independent 32-bit FNV-1a passes, hex-joined — a stable file name for
 * a URL without needing a crypto module. */
function hashUrl(url: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < url.length; i++) {
    const c = url.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x811c9dc5) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

const imageName = (url: string) => `${hashUrl(url)}.img`;

async function ensureDir(): Promise<void> {
  const info = await FileSystem.getInfoAsync(DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
  }
}

async function listDir(): Promise<string[]> {
  try {
    return await FileSystem.readDirectoryAsync(DIR);
  } catch {
    return [];
  }
}

/** URL → local file for every URL that already has a stored copy. One
 * directory listing, not one file check per item. */
export async function resolveThumbnails(
  urls: Iterable<string>,
): Promise<Map<string, ThumbUri>> {
  const present = new Set(await listDir());
  const resolved = new Map<string, ThumbUri>();
  for (const url of urls) {
    const name = imageName(url);
    if (present.has(name)) resolved.set(url, `${DIR}${name}` as ThumbUri);
  }
  return resolved;
}

async function recentlyFailed(name: string): Promise<boolean> {
  const info = await FileSystem.getInfoAsync(`${DIR}${name}${FAIL_SUFFIX}`);
  if (!info.exists) return false;
  return Date.now() - info.modificationTime * 1000 < FAIL_RETRY_MS;
}

async function downloadOne(url: string): Promise<boolean> {
  const source = downloadableUrl(url);
  const name = imageName(url);
  if (!source) return false;
  const tmp = `${DIR}${name}${TMP_SUFFIX}`;
  try {
    const download = FileSystem.createDownloadResumable(source, tmp);
    const timer = setTimeout(() => {
      void download.cancelAsync().catch(() => undefined);
    }, DOWNLOAD_TIMEOUT_MS);
    let result: Awaited<ReturnType<typeof download.downloadAsync>>;
    try {
      result = await download.downloadAsync();
    } finally {
      clearTimeout(timer);
    }
    const mime = result?.mimeType ?? "";
    const info = await FileSystem.getInfoAsync(tmp);
    const valid =
      result?.status === 200 &&
      (mime === "" || mime.startsWith("image/")) &&
      info.exists &&
      info.size > 0 &&
      info.size <= MAX_BYTES;
    if (!valid) throw new Error(`unusable image (${result?.status ?? "none"})`);
    await FileSystem.moveAsync({ from: tmp, to: `${DIR}${name}` });
    await FileSystem.deleteAsync(`${DIR}${name}${FAIL_SUFFIX}`, {
      idempotent: true,
    });
    return true;
  } catch {
    await FileSystem.deleteAsync(tmp, { idempotent: true }).catch(
      () => undefined,
    );
    await FileSystem.writeAsStringAsync(
      `${DIR}${name}${FAIL_SUFFIX}`,
      "",
    ).catch(() => undefined);
    return false;
  }
}

/**
 * Downloads every not-yet-stored image in `urls` (a few at a time, each with
 * a timeout), and removes stored copies no current item references any more
 * so the folder can't grow without bound. Returns whether any new image
 * landed, i.e. whether the widget is worth redrawing.
 */
export async function cacheThumbnails(urls: string[]): Promise<boolean> {
  const wanted = [...new Set(urls)];
  await ensureDir();

  const keep = new Set<string>();
  for (const url of wanted) {
    const name = imageName(url);
    keep.add(name);
    keep.add(`${name}${FAIL_SUFFIX}`);
  }
  const present = new Set(await listDir());
  for (const file of present) {
    if (!keep.has(file)) {
      await FileSystem.deleteAsync(`${DIR}${file}`, { idempotent: true }).catch(
        () => undefined,
      );
    }
  }

  const missing: string[] = [];
  for (const url of wanted) {
    const name = imageName(url);
    if (present.has(name)) continue;
    if (present.has(`${name}${FAIL_SUFFIX}`) && (await recentlyFailed(name))) {
      continue;
    }
    missing.push(url);
  }

  let anyNew = false;
  let next = 0;
  async function worker() {
    while (next < missing.length) {
      const url = missing[next++];
      if (url && (await downloadOne(url))) anyNew = true;
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, missing.length) }, worker),
  );
  return anyNew;
}
