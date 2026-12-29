import { Star } from "lucide-react";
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
