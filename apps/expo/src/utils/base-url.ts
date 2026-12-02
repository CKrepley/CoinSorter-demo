import Constants from "expo-constants";

/**
 * Extend this function when going to production by
 * setting the baseUrl to your production API URL.
 */
export const getBaseUrl = () => {
  // Points at the deployed CoinSorter web app's tRPC endpoint. Mobile never
  // talks to Postgres or YNAB directly — only through this URL.
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }

  /**
   * Dev fallback: gets the IP address of your host machine so a physical
   * device/emulator can reach your local `next dev` server.
   */
  const debuggerHost = Constants.expoConfig?.hostUri;
  const localhost = debuggerHost?.split(":")[0];

  if (!localhost) {
    throw new Error(
      "Failed to get localhost. Set EXPO_PUBLIC_API_URL to point to your deployed server.",
    );
  }
  return `http://${localhost}:3000`;
};
