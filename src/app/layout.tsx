import type { Metadata, Viewport } from "next";
import { APP_VERSION } from "@/lib/version";
import "./globals.css";

export const metadata: Metadata = {
  title: `bassnyamendutmendut v${APP_VERSION} - Private Tidal BitChord Addon`,
  description:
    "Private admin-only Tidal Hi-Res and Lossless BitChord addon with read-only public health telemetry, multi-account round-robin failover, and zero-proxy direct CDN streaming.",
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
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] antialiased noir-backdrop">
        {children}
      </body>
    </html>
  );
}
