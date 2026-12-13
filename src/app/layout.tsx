import { Analytics } from "@vercel/analytics/next";
import { GeistSans } from "geist/font/sans";
import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { robotsMeta } from "@/lib/launch";
import { siteMetadata } from "@/lib/seo";
import "./globals.css";

/**
 * The public site's heading face (docs/DESIGN-V2.md 3.2): Fraunces, open-licensed (SIL OFL, the
 * license is beside the file), self-hosted. Only the Latin optical-size cut is shipped.
 */
const display = localFont({
  src: "./fonts/fraunces-latin-opsz.woff2",
  variable: "--font-display-face",
  weight: "100 900",
  display: "swap",
});

export const metadata: Metadata = {
  ...siteMetadata,
  title: { default: "FeedYourBusiness", template: "%s | FeedYourBusiness" },
  // Noindex until LAUNCH_OPEN=true, with src/app/robots.ts (src/lib/launch.ts).
  robots: robotsMeta(),
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${display.variable}`}>
      <body className="min-h-dvh bg-paper text-ink antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-accent-fill focus:px-3 focus:py-2 focus:text-accent-ink"
        >
          Skip to content
        </a>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
