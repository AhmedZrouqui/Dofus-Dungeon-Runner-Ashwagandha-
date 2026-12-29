"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Crown, Search } from "lucide-react";
import type { DungeonPassportItem } from "@/lib/data/queries";
import { DIFFICULTY_GROUPS, matchesDifficultyFilter } from "@/lib/domain/difficulty";
import { formatDuration } from "@/lib/domain/time-parser";
import type { Locale } from "@/lib/domain/types";
import { getDictionary, pickLocalized } from "@/lib/i18n/dictionaries";
import { BossAvatar } from "@/components/ui/BossAvatar";
import { DifficultyChip } from "@/components/ui/DifficultyChip";

const BRACKETS = [
  { key: "all", min: 1, max: 999, label: "Tous" },
  { key: "1-50", min: 1, max: 50, label: "1–50" },
  { key: "51-100", min: 51, max: 100, label: "51–100" },
  { key: "101-150", min: 101, max: 150, label: "101–150" },
  { key: "151-190", min: 151, max: 190, label: "151–190" },
  { key: "191-200", min: 191, max: 999, label: "191–200" },
] as const;

interface PassportClientProps {
  items: DungeonPassportItem[];
  clearedCount: number;
  totalCount: number;
  locale: Locale;
}

export function PassportClient({
  items,
  clearedCount,
  totalCount,
  locale,
}: PassportClientProps) {
  const dict = getDictionary(locale);
  const [search, setSearch] = useState("");
  const [bracket, setBracket] = useState("all");
  const [area, setArea] = useState("all");
  const [diffFilter, setDiffFilter] = useState("all");

  const areas = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      set.add(pickLocalized(locale, item.dungeon.area_fr, item.dungeon.area_en));
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [items, locale]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const b = BRACKETS.find((x) => x.key === bracket) ?? BRACKETS[0];

    return items.filter(({ dungeon }) => {
      if (dungeon.level < b.min || dungeon.level > b.max) return false;
      if (!matchesDifficultyFilter(dungeon.difficulty, diffFilter)) return false;
      const dArea = pickLocalized(locale, dungeon.area_fr, dungeon.area_en);
      if (area !== "all" && dArea !== area) return false;
      if (!q) return true;
      return (
        dungeon.name_fr.toLowerCase().includes(q) ||
        dungeon.name_en.toLowerCase().includes(q) ||
        dungeon.boss_name_fr.toLowerCase().includes(q) ||
        dungeon.boss_name_en.toLowerCase().includes(q)
      );
    });
  }, [items, search, bracket, area, diffFilter, locale]);

  const pct = totalCount > 0 ? Math.round((clearedCount / totalCount) * 100) : 0;

  return (
    <div className="space-y-6">
      <section className="game-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-white">
              🗺️ {dict.dungeons.title}
            </h1>
            <p className="mt-1 text-sm font-semibold text-[#c2b8d9]">
              {dict.dungeons.subtitle}
            </p>
          </div>
          <div className="min-w-[240px]">
            <div className="mb-1 flex items-center justify-between gap-4 text-xs font-extrabold whitespace-nowrap">
              <span className="text-[#c2b8d9]">{dict.dungeons.completionLabel}</span>
              <span className="font-mono text-[#2ed573] tabular-nums">
                {clearedCount} / {totalCount} ({pct}%)
              </span>
            </div>
            <div className="h-3.5 overflow-hidden rounded-full border-2 border-[#3a3357] bg-[#141120]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#2ed573] to-[#f5b942] transition-all"
                style={{ width: `${Math.max(pct, clearedCount > 0 ? 4 : 0)}%` }}
              />
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9f95ba]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={dict.common.searchPlaceholder}
              className="w-full rounded-xl border-2 border-[#3a3357] bg-[#141120] py-2 pl-9 pr-3 text-sm font-bold text-white outline-none focus:border-[#f5b942]"
            />
          </div>

          <select
            value={area}
            onChange={(e) => setArea(e.target.value)}
            className="rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3 py-2 text-sm font-bold text-white outline-none focus:border-[#f5b942]"
          >
            <option value="all">{dict.common.allAreas}</option>
            {areas.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>

          <select
            value={diffFilter}
            onChange={(e) => setDiffFilter(e.target.value)}
            className="rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3 py-2 text-sm font-bold text-white outline-none focus:border-[#f5b942]"
          >
            {DIFFICULTY_GROUPS.map((g) => (
              <option key={g.key} value={g.key}>
                {locale === "fr" ? `Diff. : ${g.labelFr}` : `Diff.: ${g.labelEn}`}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {BRACKETS.map((b) => (
            <button
              key={b.key}
              type="button"
              onClick={() => setBracket(b.key)}
              className={`game-btn px-3 py-1 text-xs ${
                bracket === b.key ? "game-btn-gold" : "game-btn-ghost"
              }`}
            >
              {b.key === "all" ? dict.common.allLevels : `${dict.common.levelShort} ${b.label}`}
            </button>
          ))}
        </div>
      </section>

      {filtered.length === 0 ? (
        <div className="game-card p-10 text-center font-bold text-[#c2b8d9]">
          {dict.common.noResults}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map(({ dungeon, runCount, crownRun, crownHolder }) => (
            <Link
              key={dungeon.id}
              href={`/dungeons/${dungeon.slug}`}
              className="game-card group flex flex-col justify-between p-4 transition hover:-translate-y-1 hover:border-[#f5b942]"
            >
              <div className="flex items-start gap-3">
                <BossAvatar
                  src={dungeon.boss_image_url}
                  alt={pickLocalized(locale, dungeon.boss_name_fr, dungeon.boss_name_en)}
                  sizeClass="h-16 w-16"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full bg-[#38bdf8]/20 px-2 py-0.5 text-[11px] font-extrabold text-[#7dd3fc]">
                      {dict.common.levelShort} {dungeon.level}
                    </span>
                    <span className="truncate text-[11px] font-bold text-[#9f95ba]">
                      {pickLocalized(locale, dungeon.area_fr, dungeon.area_en)}
                    </span>
                  </div>
                  <h2 className="mt-1 truncate font-display text-lg font-bold text-white group-hover:text-[#f5b942]">
                    {pickLocalized(locale, dungeon.name_fr, dungeon.name_en)}
                  </h2>
                  <p className="truncate text-xs font-semibold text-[#c2b8d9]">
                    {dict.dungeons.bossLabel} :{" "}
                    {pickLocalized(locale, dungeon.boss_name_fr, dungeon.boss_name_en)}
                  </p>
                  {dungeon.difficulty && (
                    <div className="mt-1.5">
                      <DifficultyChip difficulty={dungeon.difficulty} size="sm" />
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[#2f294a] pt-3 text-xs font-bold">
                {crownRun && crownHolder ? (
                  <span className="inline-flex items-center gap-1.5 text-[#ffe29e]">
                    <Crown className="h-3.5 w-3.5 fill-[#f5b942] text-[#f5b942]" />
                    <span className="max-w-[120px] truncate">
                      {crownHolder.dofus_name || crownHolder.discord_nickname}
                    </span>
                    <span className="font-mono text-[#2ed573] tabular-nums">
                      {formatDuration(crownRun.duration_seconds)}
                    </span>
                  </span>
                ) : (
                  <span className="text-[#8e83ab]">{dict.dungeons.noCrownYet}</span>
                )}
                <span className="text-[#9f95ba]">
                  {runCount} {dict.dungeons.runsCount}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
