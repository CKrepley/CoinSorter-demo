"use client";

import { ActiveFeatureContext } from "./_ui";

export type IconName =
  | "home"
  | "compass"
  | "gear"
  | "shield"
  | "refresh"
  | "list"
  | "split"
  | "undo"
  | "calendar"
  | "wallet"
  | "chart"
  | "help"
  | "book"
  | "layers"
  | "flag"
  | "target"
  | "pencil"
  | "inbox"
  | "arrows"
  | "sprout";

const ICON_PATHS: Record<IconName, string> = {
  home: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  compass: "M12 3a9 9 0 100 18 9 9 0 000-18zM15.5 8.5l-2 5-5 2 2-5 5-2z",
  gear: "M12 9a3 3 0 100 6 3 3 0 000-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3zM9 12l2 2 4-4",
  refresh: "M20 11a8 8 0 10-2.3 5.7M20 4v7h-7",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  split: "M12 3v6M12 9L5 20M12 9l7 11M5 20h.01M19 20h.01",
  undo: "M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  wallet:
    "M3 7h16a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7zM3 7l12-3v3M16 14h.01",
  chart: "M4 20V10M10 20V4M16 20v-8M22 20H2",
  help: "M12 3a9 9 0 100 18 9 9 0 000-18zM9.5 9.5a2.5 2.5 0 114 2c-1 .7-1.5 1.2-1.5 2.5M12 17h.01",
  book: "M5 4h10a3 3 0 013 3v13H8a3 3 0 01-3-3V4zM8 4v13",
  layers: "M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5",
  flag: "M5 21V4M5 4h12l-2 4 2 4H5",
  target:
    "M12 3a9 9 0 100 18 9 9 0 000-18zM12 8a4 4 0 100 8 4 4 0 000-8zM12 12h.01",
  pencil: "M4 20l1-4L16 5l3 3L8 19l-4 1zM14 7l3 3",
  inbox: "M3 13l3-8h12l3 8v6H3v-6zM3 13h5l1 3h6l1-3h5",
  arrows: "M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4",
  sprout:
    "M12 21v-9M12 12c0-4 3-6 7-6 0 4-3 6-7 6zM12 15c0-3-2-5-6-5 0 3 2 5 6 5z",
};

export function Icon({
  name,
  className = "size-4",
}: {
  name: IconName;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

export interface Topic {
  id: string;
  label: string;
  icon?: IconName;
  /** Heading shown above this topic (and the ones after it until the next heading). */
  group?: string;
}

/**
 * Sidebar of topics on the left, one topic's content on the right. Children
 * are `Feature` cards; only the one whose id matches `active` renders (via
 * `ActiveFeatureContext`). The strip scrolls sideways on narrow screens.
 */
export function TopicLayout({
  topics,
  active,
  onSelect,
  label,
  children,
}: {
  topics: Topic[];
  active: string;
  onSelect: (id: string) => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[15.5rem_1fr]">
      <nav
        aria-label={label}
        className="flex flex-row gap-1 overflow-x-auto lg:sticky lg:top-36 lg:max-h-[calc(100vh-10rem)] lg:flex-col lg:self-start lg:overflow-y-auto"
      >
        {topics.map((t, idx) => (
          <div key={t.id} className="contents">
            {t.group && (
              <p className="text-muted-foreground px-3 pt-3 pb-1 text-[11px] font-bold tracking-wide whitespace-nowrap uppercase max-lg:hidden">
                {t.group}
              </p>
            )}
            <button
              type="button"
              onClick={() => onSelect(t.id)}
              aria-current={active === t.id ? "true" : undefined}
              className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-left text-sm whitespace-nowrap transition-colors ${
                active === t.id
                  ? "bg-primary text-primary-foreground font-semibold"
                  : "bg-muted/50 hover:bg-accent"
              }`}
            >
              {t.icon ? (
                <Icon name={t.icon} className="size-4 shrink-0" />
              ) : (
                <span className="w-4 shrink-0 text-xs opacity-60">
                  {idx + 1}
                </span>
              )}
              {t.label}
            </button>
          </div>
        ))}
      </nav>
      <div className="min-w-0">
        <ActiveFeatureContext.Provider value={active}>
          {children}
        </ActiveFeatureContext.Provider>
      </div>
    </div>
  );
}

/** A framed picture with a caption. The pictures in this Guide are drawn
 * illustrations of the screens, not screenshots. */
export function Figure({
  caption,
  children,
}: {
  caption: string;
  children: React.ReactNode;
}) {
  return (
    <figure className="flex flex-col gap-2">
      <div className="bg-muted/40 overflow-x-auto rounded-xl border p-4">
        {children}
      </div>
      <figcaption className="text-muted-foreground text-xs">
        {caption}
      </figcaption>
    </figure>
  );
}
