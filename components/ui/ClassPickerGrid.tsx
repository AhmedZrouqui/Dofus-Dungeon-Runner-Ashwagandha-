"use client";

import { useState } from "react";
import { DOFUS_CLASSES, type DofusClassInfo } from "@/lib/data/classes";
import type { DofusClassSlug, Locale } from "@/lib/domain/types";

interface ClassPickerGridProps {
  value: DofusClassSlug;
  onChange: (slug: DofusClassSlug) => void;
  locale: Locale;
}

function ClassTile({
  info,
  selected,
  locale,
  onSelect,
}: {
  info: DofusClassInfo;
  selected: boolean;
  locale: Locale;
  onSelect: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const label = locale === "fr" ? info.nameFr : info.nameEn;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group flex flex-col items-center gap-1.5 rounded-2xl border-2 px-2 py-2.5 text-xs font-extrabold transition cursor-pointer ${
        selected
          ? "scale-[1.04] border-[#f5b942] bg-[#f5b942]/20 text-white shadow-[0_6px_16px_-6px_rgba(245,185,66,0.65)]"
          : "border-[#3a3357] bg-[#161324] text-[#c2b8d9] hover:-translate-y-0.5 hover:border-[#605689] hover:text-white"
      }`}
    >
      <div
        className="flex h-11 w-11 items-center justify-center rounded-xl border-2 p-1 transition group-hover:scale-105"
        style={{
          borderColor: selected ? "#f5b942" : `${info.color}88`,
          background: `radial-gradient(circle, ${info.color}33 0%, #141120 100%)`,
        }}
      >
        {!imgFailed ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={info.imageUrl}
            alt={label}
            className="h-9 w-9 object-contain"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <span
            className="flex h-8 w-8 items-center justify-center rounded-full text-[10px] font-black text-white"
            style={{ backgroundColor: info.color }}
          >
            {info.short}
          </span>
        )}
      </div>
      <span className="max-w-full truncate">{label}</span>
    </button>
  );
}

export function ClassPickerGrid({
  value,
  onChange,
  locale,
}: ClassPickerGridProps) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
      {DOFUS_CLASSES.map((info) => (
        <ClassTile
          key={info.slug}
          info={info}
          selected={value === info.slug}
          locale={locale}
          onSelect={() => onChange(info.slug)}
        />
      ))}
    </div>
  );
}
