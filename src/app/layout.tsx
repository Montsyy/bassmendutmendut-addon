import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "bassnyamendutmendut - Tidal BitChord Addon",
  description:
    "Zero-proxy Tidal Hi-Res and Lossless BitChord addon with dynamic runtime manifest, multi-account failover, and direct CDN streaming.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] antialiased">
        {children}
      </body>
    </html>
  );
}
