import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import { isDemoMode } from "@coinsorter/api";
import { cn } from "@coinsorter/ui";
import {
  ThemeProvider,
  themeDetectorScript,
  ThemeToggle,
} from "@coinsorter/ui/theme";
import { Toaster } from "@coinsorter/ui/toast";

import { env } from "~/env";
import { TRPCReactProvider } from "~/trpc/react";

import { EditModeProvider } from "./(app)/_components/edit-mode-context";
import { TopNav } from "./_components/top-nav";
import { DemoResetButton } from "./_components/demo-reset-button";

import "~/app/styles.css";

export const metadata: Metadata = {
  metadataBase: new URL(
    env.VERCEL_ENV === "production"
      ? "https://coinsorter-demo.vercel.app"
      : "http://localhost:3000",
  ),
  title: "CoinSorter",
  description: "Detect paychecks in YNAB and distribute them to categories",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "white" },
    { media: "(prefers-color-scheme: dark)", color: "black" },
  ],
};

const geistSans = Geist({
  subsets: ["latin"],
  variable: "--font-geist-sans",
});
const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
});

export default function RootLayout(props: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* In <head> so the theme class is on <html> before anything paints. */}
        <script
          dangerouslySetInnerHTML={{ __html: themeDetectorScript }}
          suppressHydrationWarning
        />
      </head>
      <body
        className={cn(
          "bg-background text-foreground min-h-screen font-sans antialiased",
          geistSans.variable,
          geistMono.variable,
        )}
      >
        <ThemeProvider>
          <TRPCReactProvider>
            <EditModeProvider>
              {isDemoMode() && (
                <div className="bg-amber-500/15 border-b px-4 py-1 text-center text-xs font-medium text-amber-700 dark:text-amber-400">
                  Demo — all data is fictional
                  <DemoResetButton />
                </div>
              )}
              <TopNav />
              {props.children}
            </EditModeProvider>
          </TRPCReactProvider>
          <div className="fixed right-4 bottom-4">
            <ThemeToggle />
          </div>
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
