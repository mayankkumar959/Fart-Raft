import type { Metadata } from "next";
import { Fredoka } from "next/font/google";
import "./globals.css";

const fredoka = Fredoka({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-fredoka"
});

export const metadata: Metadata = {
  title: "Fart Raft — 4-Player Co-op",
  description:
    "Hilarious 3D 4-player co-op fart-propelled inflatable raft obstacle course with live WebRTC voice chat, Neon PostgreSQL leaderboard, and chaotic physics!"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fredoka.variable}>
      <body className="font-display bg-sky-400 text-slate-900 antialiased overflow-hidden select-none">
        {children}
      </body>
    </html>
  );
}
