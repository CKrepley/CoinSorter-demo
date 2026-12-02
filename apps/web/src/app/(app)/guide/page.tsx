"use client";

import { useEffect, useState } from "react";

import type { Topic } from "./_layout";
import {
  DISCOVERY_TOPICS,
  DiscoveryTab,
  PLAN_TOPICS,
  PlanTab,
} from "./_project";
import {
  ArchitectureTab,
  REFERENCE_TOPICS,
  ReferenceTab,
  SPEC_TOPICS,
  SpecsTab,
} from "./_tech";
import {
  DISTRIBUTION_TOPICS,
  DistributionTab,
  EDIT_TOPICS,
  EditMenuTab,
  OverviewTab,
  USING_TOPICS,
  UsingTab,
} from "./_user";

/**
 * Development → Guide. Static, no tRPC.
 *
 * Two halves:
 *  - User guide: plain-language help with drawn pictures of the screens
 *    (Overview, Using the app, Edit menu, Distribution).
 *  - Project docs: Discovery (why and what), Plan (status and roadmap),
 *    Architecture, Specs (how each capability works) and Reference (lookups).
 */

type Group = "User guide" | "Project docs";

const TABS: { id: string; label: string; group: Group; topics?: Topic[] }[] = [
  { id: "overview", label: "Overview", group: "User guide" },
  {
    id: "using",
    label: "Using the app",
    group: "User guide",
    topics: USING_TOPICS,
  },
  {
    id: "edit-menu",
    label: "Edit menu",
    group: "User guide",
    topics: EDIT_TOPICS,
  },
  {
    id: "distribution",
    label: "Distribution",
    group: "User guide",
    topics: DISTRIBUTION_TOPICS,
  },
  {
    id: "discovery",
    label: "Discovery",
    group: "Project docs",
    topics: DISCOVERY_TOPICS,
  },
  { id: "plan", label: "Plan", group: "Project docs", topics: PLAN_TOPICS },
  { id: "architecture", label: "Architecture", group: "Project docs" },
  { id: "specs", label: "Specs", group: "Project docs", topics: SPEC_TOPICS },
  {
    id: "reference",
    label: "Reference",
    group: "Project docs",
    topics: REFERENCE_TOPICS,
  },
];

const GROUPS: Group[] = ["User guide", "Project docs"];

function initialTopics(): Record<string, string> {
  return Object.fromEntries(
    TABS.filter((t) => t.topics).map((t) => [t.id, t.topics?.[0]?.id ?? ""]),
  );
}

export default function GuidePage() {
  const [tab, setTab] = useState("overview");
  const [topic, setTopic] = useState<Record<string, string>>(initialTopics);

  // Deep links (#p4, #f7, #edit-menu, …) pick the right tab and topic, and
  // in-page <a href="#…"> links keep working through hashchange.
  useEffect(() => {
    const apply = () => {
      const hash = window.location.hash.slice(1);
      if (!hash) return;
      if (TABS.some((t) => t.id === hash)) {
        setTab(hash);
        return;
      }
      const owner = TABS.find((t) => t.topics?.some((x) => x.id === hash));
      if (owner) {
        setTab(owner.id);
        setTopic((prev) => ({ ...prev, [owner.id]: hash }));
      }
    };
    apply();
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
  }, []);

  function selectTab(id: string) {
    setTab(id);
    window.history.replaceState(null, "", `#${id}`);
    window.scrollTo({ top: 0 });
  }
  function selectTopic(tabId: string) {
    return (id: string) => {
      setTopic((prev) => ({ ...prev, [tabId]: id }));
      window.history.replaceState(null, "", `#${id}`);
      window.scrollTo({ top: 0 });
    };
  }

  return (
    <main className="container mx-auto flex max-w-[1500px] flex-col gap-6 px-4 py-8">
      <section className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">Guide</h1>
      </section>

      <nav
        aria-label="Guide sections"
        role="tablist"
        className="bg-background/95 sticky top-[4.5rem] z-30 -mx-4 overflow-x-auto border-b px-4 backdrop-blur"
      >
        <div className="flex items-end gap-1 whitespace-nowrap">
          {GROUPS.map((group, gi) => (
            <div key={group} className="contents">
              {gi > 0 && <span className="bg-border mx-2 mb-2 h-6 w-px" />}
              <span className="text-muted-foreground mr-1 mb-2.5 text-[10px] font-bold tracking-wide uppercase">
                {group}
              </span>
              {TABS.filter((t) => t.group === group).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  onClick={() => selectTab(t.id)}
                  className={`border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                    tab === t.id
                      ? "border-primary text-foreground font-semibold"
                      : "text-muted-foreground hover:text-foreground border-transparent"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          ))}
        </div>
      </nav>

      {tab === "overview" && <OverviewTab />}
      {tab === "using" && (
        <UsingTab active={topic.using ?? ""} onSelect={selectTopic("using")} />
      )}
      {tab === "edit-menu" && (
        <EditMenuTab
          active={topic["edit-menu"] ?? ""}
          onSelect={selectTopic("edit-menu")}
        />
      )}
      {tab === "distribution" && (
        <DistributionTab
          active={topic.distribution ?? ""}
          onSelect={selectTopic("distribution")}
        />
      )}
      {tab === "discovery" && (
        <DiscoveryTab
          active={topic.discovery ?? ""}
          onSelect={selectTopic("discovery")}
        />
      )}
      {tab === "plan" && (
        <PlanTab active={topic.plan ?? ""} onSelect={selectTopic("plan")} />
      )}
      {tab === "architecture" && <ArchitectureTab />}
      {tab === "specs" && (
        <SpecsTab active={topic.specs ?? ""} onSelect={selectTopic("specs")} />
      )}
      {tab === "reference" && (
        <ReferenceTab
          active={topic.reference ?? ""}
          onSelect={selectTopic("reference")}
        />
      )}
    </main>
  );
}
