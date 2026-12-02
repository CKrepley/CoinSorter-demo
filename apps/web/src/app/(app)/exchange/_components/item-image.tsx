export function ItemImage({ src, alt }: { src: string | null; alt: string }) {
  if (!src) {
    return (
      <div className="border-input bg-background text-muted-foreground flex h-16 w-16 shrink-0 items-center justify-center rounded-md border text-center text-[10px]">
        No image
      </div>
    );
  }
  return (
    // Item photos come from arbitrary retailer URLs, so next/image's fixed
    // remote-pattern allowlist doesn't fit here — a plain img tag is the
    // right call, same as the source.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className="border-input h-16 w-16 shrink-0 rounded-md border object-cover" />
  );
}
