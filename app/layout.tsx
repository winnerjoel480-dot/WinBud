import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WinBud",
  description: "Your progress. Your next move. — a study companion for 400-level medical students.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "WinBud", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#071426",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
