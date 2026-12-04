import type { ReactNode } from "react";
import { Cormorant_Garamond, Inter } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import { LiveRegionProvider } from "@/components/LiveRegion";
import "./globals.css";

/** Editorial serif for names and headlines; clean sans for everything else (design steering section 4). */
const display = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-display",
  display: "swap",
});
const body = Inter({ subsets: ["latin"], variable: "--font-body", display: "swap" });

export const metadata = {
  title: "Rescue Memories",
  description: "Light a Candle. Keep Their Stories Alive.",
};

export const viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>
        <LiveRegionProvider>
          <AppShell>{children}</AppShell>
        </LiveRegionProvider>
      </body>
    </html>
  );
}
