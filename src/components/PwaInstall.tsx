"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Download, X } from "lucide-react";

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const PwaContext = createContext<{
  installed: boolean;
  ios: boolean;
  prompt: InstallPrompt | null;
  consume: () => void;
}>({ installed: false, ios: false, prompt: null, consume: () => {} });

export function PwaProvider({ children }: { children: ReactNode }) {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    const display = window.matchMedia("(display-mode: standalone)");
    const standalone = () => setInstalled(display.matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
    standalone();
    setIos(/iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
    const available = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    const completed = () => { setInstalled(true); setPrompt(null); };
    window.addEventListener("beforeinstallprompt", available);
    window.addEventListener("appinstalled", completed);
    display.addEventListener("change", standalone);
    if ("serviceWorker" in navigator && window.isSecureContext && process.env.NODE_ENV === "production") {
      void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", available);
      window.removeEventListener("appinstalled", completed);
      display.removeEventListener("change", standalone);
    };
  }, []);

  return <PwaContext.Provider value={{ installed, ios, prompt, consume: () => setPrompt(null) }}>{children}</PwaContext.Provider>;
}

export function PwaInstallButton({ className }: { className?: string }) {
  const { installed, ios, prompt, consume } = useContext(PwaContext);
  const [help, setHelp] = useState(false);
  const [busy, setBusy] = useState(false);
  if (installed) return null;

  async function install() {
    if (busy) return;
    if (!prompt) { setHelp(true); return; }
    setBusy(true);
    try {
      // Prompt is single-use and must be invoked by the user's own tap.
      const active = prompt;
      consume();
      await active.prompt();
      const choice = await active.userChoice;
      if (choice.outcome === "dismissed") setHelp(true);
    } catch {
      setHelp(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ position: "relative" }}>
      <button type="button" onClick={() => void install()} disabled={busy} className={className} aria-label="Install Fart Raft on your device">
        <Download size={16} aria-hidden /> {busy ? "Installing…" : "Install"}
      </button>
      {help && (
        <div role="dialog" aria-label="Install Fart Raft" style={{ position: "fixed", top: "max(68px, calc(env(safe-area-inset-top) + 58px))", right: "max(14px, env(safe-area-inset-right))", zIndex: 40, width: "min(270px, calc(100vw - 28px))", padding: 12, borderRadius: 12, background: "#183631", color: "#fff", boxShadow: "0 10px 25px #18363150", textAlign: "left", fontSize: 13 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <strong>Add Fart Raft to Home Screen</strong>
            <button type="button" aria-label="Close install instructions" onClick={() => setHelp(false)} style={{ minWidth: 44, minHeight: 44, display: "grid", placeItems: "center" }}><X size={17} aria-hidden /></button>
          </div>
          <p>{ios ? "In Safari, tap Share → Add to Home Screen → Add." : "Open your browser menu and choose Install app or Add to Home screen. If you are in an in-app browser, open the game in Chrome or Safari first."}</p>
          <p style={{ marginTop: 8, color: "#d6f875" }}>An internet connection is required to play.</p>
        </div>
      )}
    </div>
  );
}
