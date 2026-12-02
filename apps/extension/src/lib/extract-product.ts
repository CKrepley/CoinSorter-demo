export interface ExtractedProduct {
  name?: string;
  /** Plain decimal string, e.g. "1299.00" — ready for the price input. */
  price?: string;
  imageUrl?: string;
  /** Page URL without the hash or tracking parameters. */
  productUrl: string;
}

/**
 * Runs inside the shop's page via `chrome.scripting.executeScript({ func })`,
 * so it is serialized and must stay self-contained: no imports, no references
 * to anything outside this function body.
 *
 * Source preference, per field: schema.org JSON-LD `Product` → microdata /
 * product meta tags → Open Graph / Twitter tags → the page itself. Anything it
 * can't find stays undefined, and the form just leaves that field blank.
 */
export function extractProduct(): ExtractedProduct {
  type Json = Record<string, unknown>;

  const TRACKING_PARAMS = /^(utm_|fbclid$|gclid$|dclid$|msclkid$|mc_|igshid$|ref$|ref_$|_ga$|yclid$)/i;

  function clean(value: unknown): string | undefined {
    if (typeof value !== "string") return undefined;
    const text = value.replace(/\s+/g, " ").trim();
    return text || undefined;
  }

  function meta(...keys: string[]): string | undefined {
    for (const key of keys) {
      const el = document.querySelector<HTMLMetaElement>(
        `meta[property="${key}"], meta[name="${key}"], meta[itemprop="${key}"]`,
      );
      const value = clean(el?.content);
      if (value) return value;
    }
    return undefined;
  }

  function absoluteUrl(value: unknown): string | undefined {
    const text = clean(value);
    if (!text) return undefined;
    try {
      return new URL(text, location.href).href;
    } catch {
      return undefined;
    }
  }

  /** "$1,299.00" → "1299.00"; "1.299,00" → "1299.00"; 19.9 → "19.90". */
  function parsePrice(value: unknown): string | undefined {
    if (typeof value === "number") {
      return Number.isFinite(value) && value >= 0 ? value.toFixed(2) : undefined;
    }
    const text = clean(value);
    if (!text) return undefined;
    const match = /\d[\d.,\s]*/.exec(text);
    if (!match) return undefined;
    let digits = match[0].replace(/\s/g, "").replace(/[.,]+$/, "");
    const lastComma = digits.lastIndexOf(",");
    const lastDot = digits.lastIndexOf(".");
    if (lastComma > -1 && lastDot > -1) {
      // Both present: whichever comes last is the decimal separator.
      digits =
        lastComma > lastDot
          ? digits.replace(/\./g, "").replace(",", ".")
          : digits.replace(/,/g, "");
    } else if (lastComma > -1) {
      // A lone comma is a decimal point only when exactly 1-2 digits follow it.
      digits = /,\d{1,2}$/.test(digits)
        ? digits.replace(",", ".")
        : digits.replace(/,/g, "");
    }
    const number = Number(digits);
    return Number.isFinite(number) && number >= 0 ? number.toFixed(2) : undefined;
  }

  function asArray<T>(value: T | T[] | undefined | null): T[] {
    if (value === undefined || value === null) return [];
    return Array.isArray(value) ? value : [value];
  }

  function isProduct(node: Json): boolean {
    return asArray(node["@type"] as string | string[]).some(
      (t) => typeof t === "string" && /(^|[/#])(Product|ProductGroup)$/i.test(t),
    );
  }

  function collectNodes(node: unknown, out: Json[]) {
    if (Array.isArray(node)) {
      for (const child of node) collectNodes(child, out);
    } else if (node && typeof node === "object") {
      out.push(node as Json);
      collectNodes((node as Json)["@graph"], out);
    }
  }

  function jsonLdProduct(): Json | undefined {
    const nodes: Json[] = [];
    for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        collectNodes(JSON.parse(script.textContent), nodes);
      } catch {
        // Malformed JSON-LD is common; skip it.
      }
    }
    return nodes.find(isProduct);
  }

  function ldImage(value: unknown): string | undefined {
    for (const item of asArray(value)) {
      const url =
        typeof item === "string"
          ? item
          : item && typeof item === "object"
            ? ((item as Json).url ?? (item as Json).contentUrl)
            : undefined;
      const resolved = absoluteUrl(url);
      if (resolved) return resolved;
    }
    return undefined;
  }

  function ldPrice(offers: unknown): string | undefined {
    for (const offer of asArray(offers)) {
      if (!offer || typeof offer !== "object") continue;
      const o = offer as Json;
      const spec = asArray(o.priceSpecification)[0] as Json | undefined;
      const price =
        parsePrice(o.price) ??
        parsePrice(o.lowPrice) ??
        parsePrice(spec?.price) ??
        ldPrice(o.offers);
      if (price) return price;
    }
    return undefined;
  }

  function largestImage(): string | undefined {
    let best: { src: string; area: number } | undefined;
    for (const img of document.images) {
      const area = img.naturalWidth * img.naturalHeight;
      if (area < 200 * 200 || !img.currentSrc) continue;
      if (!best || area > best.area) best = { src: img.currentSrc, area };
    }
    return best?.src;
  }

  function pageUrl(): string {
    const url = new URL(location.href);
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_PARAMS.test(key)) url.searchParams.delete(key);
    }
    return url.href;
  }

  const product = jsonLdProduct();
  const microdataPrice = clean(
    document.querySelector('[itemprop="price"]')?.getAttribute("content") ??
      document.querySelector('[itemprop="price"]')?.textContent,
  );

  const name =
    clean(product?.name) ?? meta("og:title", "twitter:title") ?? clean(document.title);

  const price =
    (product ? ldPrice(product.offers) : undefined) ??
    parsePrice(meta("product:price:amount", "og:price:amount")) ??
    parsePrice(microdataPrice);

  const imageUrl =
    ldImage(product?.image) ??
    absoluteUrl(meta("og:image", "og:image:url", "twitter:image")) ??
    largestImage();

  return { name, price, imageUrl, productUrl: pageUrl() };
}
