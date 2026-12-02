"use client";

import { Skeleton } from "@coinsorter/ui/skeleton";

import { useCategoryCache } from "../_components/category-cache";
import { EmergencySection } from "./_components/emergency-section";
import { RetirementSection } from "./_components/retirement-section";

export default function ReservesPage() {
  const { categories } = useCategoryCache();

  const reservesGroup = categories.data?.categoryGroups.find(
    (g) => !g.hidden && g.name === "Reserves",
  );
  const retirementCategory = reservesGroup?.categories.find(
    (c) => !c.hidden && c.name === "Retirement",
  );

  return (
    <main className="container mx-auto flex max-w-[1500px] flex-col gap-8 px-4 py-10">
      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">Retirement</h2>
        {categories.isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : !categories.data ? (
          <p className="text-muted-foreground text-sm">
            No cached data yet — use the settings menu (top right) to refresh
            from YNAB.
          </p>
        ) : !retirementCategory ? (
          <p className="text-muted-foreground text-sm">
            No "Retirement" category found in the "Reserves" YNAB group.
          </p>
        ) : (
          <div className="animate-in fade-in-0 duration-300">
            <RetirementSection category={retirementCategory} />
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">Emergency</h2>
        <EmergencySection />
      </section>
    </main>
  );
}
