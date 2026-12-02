import { redirect } from "next/navigation";

/** Merged into /planning (Development menu). */
export default function SavingsPage() {
  redirect("/planning#savings");
}
