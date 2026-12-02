// Generic product-page scraping for the Fund Exchange item form's "Scrape"
// button: Open Graph meta tags + JSON-LD Product schema, no per-retailer
// parsers. Ported from WishingWell_v2's lib/scrape.ts.

export interface ScrapedProduct {
  name: string | null;
  description: string | null;
  price: number | null;
  imageUrl: string | null;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function extractMetaContent(html: string, attr: "property" | "name", key: string): string | null {
  const forward = new RegExp(`<meta[^>]+${attr}=["']${key}["'][^>]*content=["']([^"']*)["']`, "i");
  const backward = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*${attr}=["']${key}["']`, "i");
  const match = html.match(forward)?.[1] ?? html.match(backward)?.[1];
  return match ? decodeEntities(match) : null;
}

function parsePriceText(text: string | null): number | null {
  if (!text) return null;
  const match = /[\d.]+/.exec(text.replace(/,/g, ""));
  return match ? Number(match[0]) : null;
}

function extractJsonLdProduct(html: string): Partial<ScrapedProduct> {
  const scripts = html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const scriptMatch of scripts) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(scriptMatch[1] ?? "");
    } catch {
      continue;
    }
    const graph = Array.isArray(parsed)
      ? parsed
      : [parsed, ...((parsed as { "@graph"?: unknown[] })["@graph"] ?? [])];

    for (const node of graph) {
      const record = node as Record<string, unknown>;
      const type = record["@type"];
      const isProduct = type === "Product" || (Array.isArray(type) && type.includes("Product"));
      if (!isProduct) continue;

      const offersRaw = record.offers as Record<string, unknown> | Record<string, unknown>[] | undefined;
      const offer = Array.isArray(offersRaw) ? offersRaw[0] : offersRaw;
      const priceSpec = offer?.priceSpecification as Record<string, unknown> | undefined;
      const price = offer?.price ?? priceSpec?.price;
      const image = record.image;

      return {
        name: typeof record.name === "string" ? record.name : null,
        description: typeof record.description === "string" ? record.description : null,
        price: price != null ? Number(price) : null,
        imageUrl:
          typeof image === "string"
            ? image
            : Array.isArray(image)
              ? ((image[0] as string | undefined) ?? null)
              : null,
      };
    }
  }
  return {};
}

export function scrapeHtml(html: string): ScrapedProduct {
  const jsonLd = extractJsonLdProduct(html);

  const ogTitle = extractMetaContent(html, "property", "og:title");
  const ogDescription =
    extractMetaContent(html, "property", "og:description") ?? extractMetaContent(html, "name", "description");
  const ogImage = extractMetaContent(html, "property", "og:image");
  const ogPriceText =
    extractMetaContent(html, "property", "product:price:amount") ??
    extractMetaContent(html, "property", "og:price:amount");

  return {
    name: jsonLd.name ?? ogTitle,
    description: jsonLd.description ?? ogDescription,
    price: jsonLd.price ?? parsePriceText(ogPriceText),
    imageUrl: jsonLd.imageUrl ?? ogImage,
  };
}
