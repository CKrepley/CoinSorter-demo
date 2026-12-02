"use client";

import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "~/trpc/react";

/**
 * Shared by the investments page and the nav's settings menu (`SchwabSection`
 * in `apps/web/src/app/_components/settings-menu.tsx`, which owns the actual
 * connect/reconnect/refresh UI now) so both agree on configured/connected
 * state from one query.
 */
export function useSchwabStatus() {
  const trpc = useTRPC();
  return useQuery(trpc.investments.status.queryOptions());
}
