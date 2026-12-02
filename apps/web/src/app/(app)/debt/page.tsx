import { redirect } from "next/navigation";

/** Merged into /planning (Development menu). */
export default function DebtPage() {
  redirect("/planning#debt");
}
