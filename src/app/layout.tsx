import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "bassnyamendutmendut v5.5.0 - Multi-Lane Private BitChord Addon",
  description:
    "Private admin-only multi-lane BitChord addon (Tidal, NetEase Non-VIP, Internet Archive) with read-only public health telemetry, multi-account round-robin failover, and zero-proxy direct CDN streaming.",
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
