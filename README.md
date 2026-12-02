# CoinSorter (demo edition)

A YNAB companion app: detects paychecks and distributes them across budget
categories by rule, plus budgeting/schedule/reserves/mortgage/retirement tools.
Built with Next.js, tRPC, Drizzle (Postgres), and an Expo mobile app, in a
Turborepo/pnpm monorepo.

**This repository runs entirely on invented data.** Set `DEMO_MODE=1` and the
YNAB client is replaced by an in-memory fake (`packages/ynab-client/src/demo`),
Schwab is stubbed, cron/scrape endpoints no-op, and the database is seeded with a
made-up household (`packages/db/src/seed-demo-core.ts`). No real service is
ever contacted in demo mode.

## Run it

```sh
pnpm install
cp .env.demo.example .env.demo      # fill in a Postgres DATABASE_URL
cd packages/db
pnpm exec dotenv -e ../../.env.demo -- drizzle-kit push --force
pnpm seed:demo
cd ../../apps/web
pnpm exec dotenv -e ../../.env.demo -- next dev -p 3100
```

The in-app **Reset demo** button re-seeds the database.

See `docs/APP-OVERVIEW.md` for a walkthrough of the pages and money flow.
