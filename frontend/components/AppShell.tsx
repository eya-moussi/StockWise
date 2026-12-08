"use client";

import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import Sidebar from "@/components/Sidebar";
import Header from "@/components/Header";

function subscribeToDesktop(callback: () => void) {
  const mediaQuery = window.matchMedia("(min-width: 1024px)");
  mediaQuery.addEventListener("change", callback);

  return () => {
    mediaQuery.removeEventListener("change", callback);
  };
}

function getIsDesktopSnapshot() {
  return window.matchMedia("(min-width: 1024px)").matches;
}

function getServerIsDesktopSnapshot() {
  return true;
}

export default function AppShell({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [navOpen, setNavOpen] = useState(false);
  const isDesktop = useSyncExternalStore(
    subscribeToDesktop,
    getIsDesktopSnapshot,
    getServerIsDesktopSnapshot
  );
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  const openNav = useCallback(() => setNavOpen(true), []);
  const closeNav = useCallback(() => setNavOpen(false), []);

  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar
        open={navOpen}
        onClose={closeNav}
        inert={!isDesktop && !navOpen}
        menuButtonRef={menuButtonRef}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          onMenuClick={openNav}
          menuOpen={navOpen}
          menuButtonRef={menuButtonRef}
        />

        <main className="flex-1 p-4 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
