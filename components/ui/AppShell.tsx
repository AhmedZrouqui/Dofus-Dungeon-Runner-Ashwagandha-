"use client";

import { usePathname } from "next/navigation";

interface AppShellProps {
  navbar: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({ navbar, children }: AppShellProps) {
  const pathname = usePathname();
  const isAuthPage =
    pathname.startsWith("/login") || pathname.startsWith("/unauthorized");

  if (isAuthPage) {
    return <div className="min-h-screen w-full">{children}</div>;
  }

  return (
    <>
      {navbar}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {children}
      </main>
      <footer className="mt-10 border-t-2 border-[#2a2442] bg-[#141120]/80 py-6 text-center text-sm font-semibold text-[#9f95ba]">
        <p className="font-display">
          Ashwagandha Dungeon Runner — Défis Donjons Dofus 3 (Unity) • /join • /submit • /leaderboard
        </p>
      </footer>
    </>
  );
}
