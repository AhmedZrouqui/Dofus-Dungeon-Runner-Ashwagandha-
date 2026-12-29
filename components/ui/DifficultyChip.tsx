import { Skull, Star } from "lucide-react";
import { getDifficultyInfo } from "@/lib/domain/difficulty";

interface DifficultyChipProps {
  difficulty: number | null | undefined;
  size?: "sm" | "md";
}

export function DifficultyChip({
  difficulty,
  size = "sm",
}: DifficultyChipProps) {
  const info = getDifficultyInfo(difficulty);
  if (!info) return null;

  if (info.isImpossible) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border-2 border-[#fb7185] bg-gradient-to-r from-[#4a044e] via-[#881337] to-[#3b0764] font-black uppercase tracking-wider text-[#fff1f2] shadow-[0_0_16px_-2px_rgba(244,63,94,0.75)] ${
          size === "sm" ? "px-2.5 py-0.5 text-[10px]" : "px-3.5 py-1 text-xs"
        }`}
      >
        <Skull
          className={`${size === "sm" ? "h-3 w-3" : "h-4 w-4"} text-[#fda4af]`}
        />
        <span>{info.label}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border-2 font-extrabold tracking-wide ${
        size === "sm" ? "px-2.5 py-0.5 text-[11px]" : "px-3 py-1 text-xs"
      }`}
      style={{
        borderColor: `${info.color}aa`,
        backgroundColor: `${info.color}24`,
        color: info.textColor,
      }}
    >
      <Star
        className={size === "sm" ? "h-3 w-3" : "h-3.5 w-3.5"}
        style={{ fill: info.color, color: info.color }}
      />
      <span className="font-mono tabular-nums">{info.stars}/10</span>
      <span>•</span>
      <span>{info.label}</span>
    </span>
  );
}
