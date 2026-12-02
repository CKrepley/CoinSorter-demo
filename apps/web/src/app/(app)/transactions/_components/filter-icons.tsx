"use client";

export function EyeOffIcon() {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden>
      <path
        d="M3 3l18 18M10.6 5.2A10.9 10.9 0 0 1 12 5c5 0 9 4 10 7a12.5 12.5 0 0 1-3.1 4.2M6.6 6.6C4.4 8 2.9 10 2 12c1 3 5 7 10 7 1.4 0 2.7-.3 3.9-.8M9.5 9.9a3 3 0 0 0 4.2 4.2"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Same lock glyph `StatusIcon` draws for a "reconciled" transaction — reused
 * here so the reconciled-hide checkbox visually matches what it's hiding. */
export function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden>
      <rect x={5} y={11} width={14} height={9} rx={2} className="fill-green-600" />
      <path
        d="M8 11V7a4 4 0 0 1 8 0v4"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        className="text-green-600"
      />
    </svg>
  );
}

/** Two opposing arrows — stands in for "assignment/transfer" the same way
 * `LockIcon` stands in for "reconciled". Uses `currentColor` rather than a
 * fixed class so callers (the filter checkbox vs. a per-row status color)
 * can tint it via their own wrapping element's text color. */
export function SwapIcon() {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden>
      <path
        d="M4 8h13m0 0-3.5-3.5M17 8l-3.5 3.5M20 16H7m0 0 3.5-3.5M7 16l3.5 3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
