"use client";

import { useParams, useRouter } from "next/navigation";

import { DistributeForm } from "../../_components/distribute-form";

export default function DistributePage() {
  const params = useParams<{ matchId: string }>();
  const router = useRouter();

  return (
    <main className="container mx-auto flex max-w-[1500px] flex-col gap-6 px-4 py-12">
      <DistributeForm
        matchId={params.matchId}
        onApplied={() => router.push("/distribution")}
      />
    </main>
  );
}
