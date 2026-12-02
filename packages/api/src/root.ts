import { appSettingsRouter } from "./router/app-settings";
import { debtRouter } from "./router/debt";
import { demoRouter } from "./router/demo";
import { distributionRouter } from "./router/distribution";
import { fundExchangeRouter } from "./router/fund-exchange";
import { investmentsRouter } from "./router/investments";
import { mortgageRouter } from "./router/mortgage";
import { paycheckRouter } from "./router/paycheck";
import { reservesRouter } from "./router/reserves";
import { reservoirRouter } from "./router/reservoir";
import { savingsSweepRouter } from "./router/savings-sweep";
import { scheduleRouter } from "./router/schedule";
import { transferRouter } from "./router/transfer";
import { ynabRouter } from "./router/ynab";
import { createTRPCRouter } from "./trpc";

export const appRouter = createTRPCRouter({
  ynab: ynabRouter,
  paycheck: paycheckRouter,
  distribution: distributionRouter,
  reservoir: reservoirRouter,
  savingsSweep: savingsSweepRouter,
  schedule: scheduleRouter,
  transfer: transferRouter,
  reserves: reservesRouter,
  fundExchange: fundExchangeRouter,
  investments: investmentsRouter,
  mortgage: mortgageRouter,
  debt: debtRouter,
  appSettings: appSettingsRouter,
  demo: demoRouter,
});

// export type definition of API
export type AppRouter = typeof appRouter;
