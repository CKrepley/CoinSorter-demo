import type { ExtractedProduct } from "./extract-product";
import { extractProduct } from "./extract-product";
import { getApiUrl } from "./settings";

/**
 * Reads product details from the tab the popup was opened on. `activeTab` is
 * granted by the toolbar click that opened the popup, so no broad host access
 * is needed. Returns null on pages we can't or shouldn't read (browser pages,
 * the web store, CoinSorter itself) — the form then just starts blank.
 */
export async function readActiveTabProduct(): Promise<ExtractedProduct | null> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined || !tab.url) return null;

    const url = new URL(tab.url);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.origin === new URL(await getApiUrl()).origin) return null;

    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractProduct,
    });
    return result?.result ?? null;
  } catch {
    // Restricted pages (Chrome Web Store, PDFs viewer, etc.) reject injection.
    return null;
  }
}
