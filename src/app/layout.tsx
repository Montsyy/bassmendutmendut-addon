import type { Metadata, Viewport } from "next";
import { Red_Hat_Text, Instrument_Sans, Source_Code_Pro } from "next/font/google";
import { PlayerProvider } from "@/components/PlayerContext";
import "./globals.css";

const redHatText = Red_Hat_Text({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  display: "swap",
  variable: "--font-display",
});

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-sans",
});

const sourceCodePro = Source_Code_Pro({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "bassnyamendutmendut v5.7 - Multi-Lane Web Player & Private BitChord Addon",
  description:
    "Public multi-lane direct CDN web music player (Tidal, NetEase Non-VIP, Internet Archive) with read-only health telemetry and private admin-only BitChord addon workspace.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("theme");if(t!=="light"&&t!=="dark"){t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}var d=document.documentElement;d.classList.toggle("dark",t==="dark");d.setAttribute("data-theme",t);d.style.colorScheme=t;}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      suppressHydrationWarning
      className={`${redHatText.variable} ${instrumentSans.variable} ${sourceCodePro.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="bg-surface text-on-surface font-body antialiased min-h-screen">
        <PlayerProvider>{children}</PlayerProvider>
      </body>
    </html>
  );
}
