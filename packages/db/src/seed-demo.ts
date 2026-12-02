/**
 * CLI wrapper for the demo seed — run via `pnpm -F @coinsorter/db seed:demo`
 * against a throwaway demo database ONLY. The actual seeding lives in
 * `seed-demo-core.ts` (also used by the in-app "Reset demo" button).
 *
 * Safety gates (all required):
 *   - DEMO_MODE=1
 *   - DATABASE_URL set
 *   - DEMO_DATABASE_CONFIRM === hostname of DATABASE_URL
 *   - (in the core) if any seeded table already has rows, app_settings must
 *     exist with localTestingEnabled=true, else abort before deleting anything.
 */
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";

import * as schema from "./schema";
import { seedDemo } from "./seed-demo-core";

function fail(msg: string): never {
  console.error(`\nseed:demo ABORTED — ${msg}\n`);
  process.exit(1);
}

if (process.env.DEMO_MODE !== "1") fail("DEMO_MODE must be exactly '1'.");
const url = process.env.DATABASE_URL;
if (!url) fail("DATABASE_URL is not set.");
let host: string;
try {
  host = new URL(url).hostname;
} catch {
  fail("DATABASE_URL is not a parseable URL.");
}
if (process.env.DEMO_DATABASE_CONFIRM !== host) {
  fail(
    `DEMO_DATABASE_CONFIRM must equal the database host ("${host}") to confirm you mean to wipe and seed it.`,
  );
}

console.log(`seed:demo — target host: ${host}`);
seedDemo(drizzle({ client: neon(url), schema, casing: "snake_case" }))
  .then(() => console.log("Done."))
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
