"use client";

import { useState } from "react";
import { getDofusClass, getDofusClassName } from "@/lib/data/classes";
import type { Locale } from "@/lib/domain/types";

interface ClassChipProps {
  classSlug: string | null | undefined;
  locale: Locale;
  size?: "sm" | "md";
}

export function ClassChip({ classSlug, locale, size = "sm" }: ClassChipProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const info = getDofusClass(classSlug);
  const label = getDofusClassName(classSlug, locale);

  if (!info) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#463e68] bg-[#2a2540] px-2.5 py-0.5 text-xs font-bold text-[#c2b8d9]">
        {label}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-bold tracking-wide ${
        size === "sm" ? "py-0.5 pl-1 pr-2.5 text-xs" : "py-1 pl-1.5 pr-3 text-sm"
      }`}
      style={{
        backgroundColor: `${info.color}24`,
        borderColor: `${info.color}88`,
        color: "#fff9ed",
      }}
    >
      {!imgFailed ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={info.imageUrl}
          alt={label}
          className={`${size === "sm" ? "h-4 w-4" : "h-5 w-5"} rounded-full bg-[#161325]/60 object-contain`}
          onError={() => setImgFailed(true)}
        />
      ) : (
        <span
          className="h-2.5 w-2.5 rounded-full shadow-sm"
          style={{ backgroundColor: info.color }}
        />
      )}
      <span>{label}</span>
    </span>
  );
}
