import type { Metadata, Viewport } from "next";
import { Onest } from "next/font/google";
import "../../globals.css";

const onest = Onest({ subsets: ["latin", "cyrillic", "cyrillic-ext"], variable: "--font-onest", display: "swap" });

// Embedded in other people's websites: never indexed.
export const metadata: Metadata = { title: "Chat", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function WidgetLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={onest.variable}>
      <body className="h-dvh overflow-hidden bg-white">{children}</body>
    </html>
  );
}
