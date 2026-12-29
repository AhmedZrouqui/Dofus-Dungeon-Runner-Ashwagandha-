"use client";

import confetti from "canvas-confetti";
import { useMemo, useState } from "react";
import { Dices, Sparkles } from "lucide-react";
import {
  DIFFICULTY_GROUPS,
  DIFFICULTY_LEVELS,
  matchesDifficultyFilter,
} from "@/lib/domain/difficulty";
import type { Dungeon, Locale } from "@/lib/domain/types";
import { getDictionary, pickLocalized } from "@/lib/i18n/dictionaries";
import { BossAvatar } from "@/components/ui/BossAvatar";
import { DifficultyChip } from "@/components/ui/DifficultyChip";

const SLICE_COLORS = [
  "#f5b942",
  "#2ed573",
  "#38bdf8",
  "#ff5c5c",
  "#a78bfa",
  "#fb923c",
  "#2dd4bf",
  "#f078b6",
];

const BRACKETS = [
  { key: "all", min: 1, max: 999, labelFr: "Tous", labelEn: "All" },
  { key: "1-50", min: 1, max: 50, labelFr: "1–50", labelEn: "1–50" },
  { key: "51-100", min: 51, max: 100, labelFr: "51–100", labelEn: "51–100" },
  { key: "101-150", min: 101, max: 150, labelFr: "101–150", labelEn: "101–150" },
  { key: "151-190", min: 151, max: 190, labelFr: "151–190", labelEn: "151–190" },
  { key: "191-200", min: 191, max: 999, labelFr: "191–200", labelEn: "191–200" },
] as const;

interface DestinyWheelProps {
  dungeons: Dungeon[];
  recentDungeonIds: number[];
  locale: Locale;
  onSelectDungeon: (dungeon: Dungeon) => void;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

export function DestinyWheel({
  dungeons,
  recentDungeonIds,
  locale,
  onSelectDungeon,
}: DestinyWheelProps) {
  const dict = getDictionary(locale);
  const [bracket, setBracket] = useState<string>("all");
  const [diffFilter, setDiffFilter] = useState<string>("all");
  const [excludeRecent, setExcludeRecent] = useState(true);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [winner, setWinner] = useState<Dungeon | null>(null);

  const candidates = useMemo(() => {
    const b = BRACKETS.find((x) => x.key === bracket) ?? BRACKETS[0];
    const recentSet = new Set(recentDungeonIds);
    const filtered = dungeons.filter((d) => {
      if (d.level < b.min || d.level > b.max) return false;
      if (!matchesDifficultyFilter(d.difficulty, diffFilter)) return false;
      if (excludeRecent && recentSet.has(d.id)) return false;
      return true;
    });
    return filtered.slice(0, 16);
  }, [dungeons, recentDungeonIds, bracket, diffFilter, excludeRecent]);

  const sliceAngle = candidates.length > 0 ? 360 / candidates.length : 360;

  function spin() {
    if (spinning || candidates.length === 0) return;
    setSpinning(true);
    setWinner(null);

    const winnerIdx = Math.floor(Math.random() * candidates.length);
    const centerOfSlice = winnerIdx * sliceAngle + sliceAngle / 2;
    const normalizedCurrent = ((rotation % 360) + 360) % 360;
    const targetMod = (360 - centerOfSlice) % 360;
    const delta = ((targetMod - normalizedCurrent + 360) % 360) + 360 * 5;
    const nextRotation = rotation + delta;

    setRotation(nextRotation);

    setTimeout(() => {
      const picked = candidates[winnerIdx];
      setWinner(picked);
      setSpinning(false);
      void confetti({
        particleCount: 120,
        spread: 90,
        origin: { y: 0.6 },
        colors: ["#f5b942", "#2ed573", "#38bdf8", "#ff5c5c"],
      });
    }, 4100);
  }

  return (
    <div className="game-card p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold text-white">
            <Dices className="h-6 w-6 text-[#f5b942]" />
            {dict.admin.wheelTitle}
          </h2>
          <p className="text-sm font-semibold text-[#c2b8d9]">
            {dict.admin.wheelSubtitle}
          </p>
        </div>

        <label className="flex cursor-pointer items-center gap-2 rounded-xl border-2 border-[#3a3357] bg-[#161324] px-3 py-1.5 text-xs font-bold text-[#e5dcf7]">
          <input
            type="checkbox"
            checked={excludeRecent}
            onChange={(e) => setExcludeRecent(e.target.checked)}
            className="h-4 w-4 accent-[#f5b942]"
          />
          {dict.admin.excludeRecentLabel}
        </label>
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        {BRACKETS.map((b) => (
          <button
            key={b.key}
            type="button"
            disabled={spinning}
            onClick={() => {
              setBracket(b.key);
              setWinner(null);
            }}
            className={`game-btn px-3 py-1 text-xs ${
              bracket === b.key ? "game-btn-gold" : "game-btn-ghost"
            }`}
          >
            {locale === "fr" ? b.labelFr : b.labelEn}
          </button>
        ))}
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        {DIFFICULTY_GROUPS.map((g) => (
          <button
            key={g.key}
            type="button"
            disabled={spinning}
            onClick={() => {
              setDiffFilter(g.key);
              setWinner(null);
            }}
            className={`game-btn px-2.5 py-1 text-[11px] ${
              diffFilter === g.key ? "game-btn-sky" : "game-btn-ghost"
            }`}
          >
            {locale === "fr" ? g.labelFr : g.labelEn}
          </button>
        ))}
        <select
          disabled={spinning}
          value={diffFilter.startsWith("exact:") ? diffFilter : ""}
          onChange={(e) => {
            setDiffFilter(e.target.value || "all");
            setWinner(null);
          }}
          className="rounded-xl border-2 border-[#3a3357] bg-[#141120] px-2.5 py-1 text-[11px] font-bold text-white outline-none focus:border-[#38bdf8]"
        >
          <option value="">
            {locale === "fr" ? "Étoile exacte..." : "Exact star..."}
          </option>
          {DIFFICULTY_LEVELS.map((lvl) => (
            <option key={lvl.stars} value={`exact:${lvl.stars}`}>
              ★ {lvl.stars}/10 — {lvl.label}
            </option>
          ))}
          <option value="exact:100">💀 IMPOSSIBLE (Boss Final)</option>
        </select>
      </div>

      {candidates.length === 0 ? (
        <p className="rounded-2xl border-2 border-dashed border-[#3a3357] p-8 text-center font-bold text-[#c2b8d9]">
          {dict.admin.noWheelCandidates}
        </p>
      ) : (
        <div className="grid items-center gap-6 lg:grid-cols-[1fr_280px]">
          <div className="relative mx-auto flex h-72 w-72 items-center justify-center sm:h-80 sm:w-80">
            {/* Golden pointer at top */}
            <div
              className="absolute -top-2 left-1/2 z-20 h-0 w-0 -translate-x-1/2 border-l-[14px] border-r-[14px] border-t-[26px] border-l-transparent border-r-transparent border-t-[#f5b942] drop-shadow-[0_4px_6px_rgba(0,0,0,0.6)]"
              aria-hidden="true"
            />

            <svg
              viewBox="0 0 300 300"
              className="h-full w-full drop-shadow-[0_12px_28px_rgba(0,0,0,0.6)]"
              style={{
                transform: `rotate(${rotation}deg)`,
                transition: spinning
                  ? "transform 4s cubic-bezier(0.14, 0.85, 0.18, 1)"
                  : "none",
              }}
            >
              <circle cx="150" cy="150" r="146" fill="#181427" stroke="#f5b942" strokeWidth="6" />
              {candidates.map((d, i) => {
                const start = i * sliceAngle;
                const end = start + sliceAngle;
                const p1 = polarToCartesian(150, 150, 140, start);
                const p2 = polarToCartesian(150, 150, 140, end);
                const largeArc = sliceAngle > 180 ? 1 : 0;
                const pathData = `M 150 150 L ${p1.x} ${p1.y} A 140 140 0 ${largeArc} 1 ${p2.x} ${p2.y} Z`;
                const mid = start + sliceAngle / 2;
                const labelPos = polarToCartesian(150, 150, 88, mid);
                const label = pickLocalized(locale, d.name_fr, d.name_en);
                const shortLabel = label.length > 14 ? `${label.slice(0, 12)}…` : label;

                return (
                  <g key={d.id}>
                    <path
                      d={pathData}
                      fill={SLICE_COLORS[i % SLICE_COLORS.length]}
                      stroke="#161325"
                      strokeWidth="2"
                    />
                    <text
                      x={labelPos.x}
                      y={labelPos.y}
                      fill="#161325"
                      fontSize="9.5"
                      fontWeight="800"
                      textAnchor="middle"
                      dominantBaseline="middle"
                      transform={`rotate(${mid - 90}, ${labelPos.x}, ${labelPos.y})`}
                    >
                      {shortLabel}
                    </text>
                  </g>
                );
              })}
              <circle cx="150" cy="150" r="22" fill="#161325" stroke="#f5b942" strokeWidth="5" />
              <image href="/ashwagandha-icon.png" x="128" y="128" width="44" height="44" />
            </svg>
          </div>

          <div className="flex flex-col items-center gap-4 text-center">
            <button
              type="button"
              disabled={spinning}
              onClick={spin}
              className="game-btn game-btn-gold w-full py-3.5 text-lg"
            >
              <Dices className="h-5 w-5" />
              {spinning ? dict.admin.spinningBtn : dict.admin.spinBtn}
            </button>

            {winner && (
              <div className="game-card-gold animate-pop-in w-full p-4">
                <p className="mb-2 flex items-center justify-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#f5b942]">
                  <Sparkles className="h-4 w-4" />
                  {locale === "fr" ? "Le destin a parlé !" : "Destiny has spoken!"}
                </p>
                <div className="flex justify-center">
                  <BossAvatar
                    src={winner.boss_image_url}
                    alt={winner.boss_name_fr}
                    sizeClass="h-20 w-20"
                  />
                </div>
                <p className="mt-2 font-display text-lg font-bold text-white">
                  {pickLocalized(locale, winner.name_fr, winner.name_en)}
                </p>
                <p className="text-xs font-semibold text-[#c2b8d9]">
                  {dict.common.levelShort} {winner.level} •{" "}
                  {pickLocalized(locale, winner.area_fr, winner.area_en)}
                </p>
                {winner.difficulty && (
                  <div className="mt-2 flex justify-center">
                    <DifficultyChip difficulty={winner.difficulty} size="sm" />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onSelectDungeon(winner)}
                  className="game-btn game-btn-emerald mt-3 w-full py-2 text-sm"
                >
                  {dict.admin.useDungeonBtn}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
