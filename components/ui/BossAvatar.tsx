"use client";

import { useState } from "react";
import { Shield } from "lucide-react";

interface BossAvatarProps {
  src: string | null | undefined;
  alt: string;
  sizeClass?: string;
}

export function BossAvatar({
  src,
  alt,
  sizeClass = "h-24 w-24",
}: BossAvatarProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center rounded-2xl border-2 border-[#f5b942]/60 bg-gradient-to-br from-[#352c1b] to-[#1e1a2e] text-[#f5b942] shadow-lg ${sizeClass}`}
        aria-label={alt}
      >
        <Shield className="h-1/2 w-1/2" />
      </div>
    );
  }

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-2xl border-2 border-[#f5b942]/70 bg-gradient-to-br from-[#2d2544] to-[#181427] p-1 shadow-lg ${sizeClass}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        className="h-full w-full rounded-xl object-contain"
        onError={() => setFailed(true)}
      />
    </div>
  );
}
