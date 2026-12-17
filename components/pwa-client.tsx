"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Trophy, CalendarDays, ClipboardList, Download, Share, X } from "lucide-react";

/**
 * Phone-app support for Hilhi Youth Basketball:
 *  - registers the service worker (installable app + offline fallback)
 *  - shows an "Install app" banner in the browser (Android: one tap, iPhone: how-to)
 *  - shows a bottom tab bar ONLY when the site is opened as the installed app,
 *    so the normal website looks exactly the same as before.
 */

const APP_NAME = "Hilhi Hoops";
const DISMISS_KEY = "hilhi-install-dismissed";
const DISMISS_DAYS = 14;

const TABS = [
  { href: "/", label: "Home", Icon: Home },
  { href: "/tournaments", label: "Live Scores", Icon: Trophy },
  { href: "/camp-schedule", label: "Camp", Icon: CalendarDays },
  { href: "/register", label: "Register", Icon: ClipboardList },
];

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export default function PwaClient() {
  const pathname = usePathname() || "/";
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [showIos, setShowIos] = useState(false);
  const [allowBanner, setAllowBanner] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    if (isStandalone()) return;

    try {
      const ts = Number(localStorage.getItem(DISMISS_KEY) || 0);
      if (ts && Date.now() - ts < DISMISS_DAYS * 86400000) return;
    } catch {}
    setAllowBanner(true);

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as InstallEvent);
    };
    const onInstalled = () => {
      setInstallEvent(null);
      setShowIos(false);
      setAllowBanner(false);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    const ua = navigator.userAgent;
    const isIos =
      /iphone|ipad|ipod/i.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (isIos) timer = setTimeout(() => setShowIos(true), 4000);

    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (pathname.startsWith("/admin")) return null;

  function dismiss() {
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch {}
    setInstallEvent(null);
    setShowIos(false);
    setAllowBanner(false);
  }

  async function install() {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice.catch(() => null);
    setInstallEvent(null);
    setAllowBanner(false);
  }

  const showBanner = allowBanner && (installEvent || showIos);

  return (
    <>
      {showBanner && (
        <div className="fixed inset-x-3 bottom-3 z-[60] rounded-2xl border border-white/15 bg-[#101a33] p-4 shadow-2xl md:hidden">
          <button onClick={dismiss} aria-label="Close" className="absolute right-2 top-2 p-1 text-gray-400">
            <X className="h-4 w-4" />
          </button>
          <p className="pr-6 text-sm font-bold text-white">Get the {APP_NAME} app</p>
          <p className="mt-1 text-xs text-gray-300">
            Live scores, schedules and registration — one tap from your home screen.
          </p>
          {installEvent ? (
            <button
              onClick={install}
              className="mt-3 inline-flex items-center gap-2 rounded-full bg-blue-600 px-4 py-2 text-sm font-bold text-white"
            >
              <Download className="h-4 w-4" /> Install app
            </button>
          ) : (
            <p className="mt-3 flex flex-wrap items-center gap-1 text-xs text-gray-200">
              Tap <Share className="inline h-4 w-4 text-blue-400" /> <b>Share</b>, then <b>Add to Home Screen</b>.
            </p>
          )}
        </div>
      )}

      {/* Installed-app tab bar (hidden in a normal browser) */}
      <div aria-hidden className="hidden h-[4.5rem] [@media(display-mode:standalone)]:block" />
      <nav
        aria-label="App navigation"
        className="fixed inset-x-0 bottom-0 z-50 hidden border-t border-white/10 bg-[#0B1224]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur [@media(display-mode:standalone)]:flex"
      >
        {TABS.map(({ href, label, Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
          return (
            <Link
              key={href}
              href={href}
              className={`flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold ${
                active ? "text-blue-400" : "text-gray-400"
              }`}
            >
              <Icon className="h-5 w-5" />
              {label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
