import type { Metadata } from "next";
import { Fredoka, JetBrains_Mono, Nunito } from "next/font/google";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { NavBarServer } from "@/components/ui/NavBarServer";
import "./globals.css";

const fredoka = Fredoka({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-fredoka",
});

const nunito = Nunito({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-nunito",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "700"],
  variable: "--font-jetbrains",
});

export const metadata: Metadata = {
  title: "Ashwagandha Dungeon Runner — Défis Donjons Dofus 3",
  description:
    "Le QG ludique de notre guilde Discord pour les défis hebdomadaires de donjons Dofus 3 (Unity) !",
};

function NavSkeleton() {
  return (
    <header className="sticky top-0 z-40 h-16 border-b-2 border-[#3a3357] bg-[#171426]/90 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between px-4">
        <div className="h-9 w-44 animate-pulse rounded-2xl bg-[#27223b]" />
        <div className="h-9 w-64 animate-pulse rounded-2xl bg-[#27223b]" />
      </div>
    </header>
  );
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="fr"
      className={`${fredoka.variable} ${nunito.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <Suspense fallback={<div className="min-h-screen w-full" />}>
          <AppShell
            navbar={
              <Suspense fallback={<NavSkeleton />}>
                <NavBarServer />
              </Suspense>
            }
          >
            {children}
          </AppShell>
        </Suspense>
      </body>
    </html>
  );
}
