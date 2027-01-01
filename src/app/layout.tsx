import type { Metadata, Viewport } from "next";
import { Fredoka } from "next/font/google";
import "./globals.css";
import { PwaProvider } from "@/components/PwaInstall";

const fredoka = Fredoka({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-fredoka"
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#183631"
};

export const metadata: Metadata = {
  title: "Fart Raft — 2–6 Player Co-op",
  applicationName: "Fart Raft",
  manifest: "/manifest.webmanifest",
  icons: { icon: [{ url: "/icons/raft-192.png", sizes: "192x192", type: "image/png" }], apple: [{ url: "/icons/raft-180.png", sizes: "180x180", type: "image/png" }] },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Fart Raft" },
  description:
    "Hilarious 3D 2–6 player co-op fart-propelled inflatable raft obstacle course with LiveKit voice chat, Neon PostgreSQL leaderboard, and chaotic physics!"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fredoka.variable}>
      <body className="font-display bg-sky-400 text-slate-900 antialiased overflow-hidden select-none">
        <PwaProvider>{children}</PwaProvider>
      </body>
    </html>
  );
}
