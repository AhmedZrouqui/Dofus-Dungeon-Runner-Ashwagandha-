import { Crown } from "lucide-react";
import { getDofusClass } from "@/lib/data/classes";

interface PlayerAvatarProps {
  name: string;
  avatarUrl?: string | null;
  classSlug?: string | null;
  size?: "sm" | "md" | "lg";
  crowned?: boolean;
}

const SIZE_CLASSES = {
  sm: "h-8 w-8 text-xs",
  md: "h-11 w-11 text-sm",
  lg: "h-16 w-16 text-xl",
};

export function PlayerAvatar({
  name,
  avatarUrl,
  classSlug,
  size = "md",
  crowned = false,
}: PlayerAvatarProps) {
  const classInfo = getDofusClass(classSlug);
  const accent = classInfo?.color ?? "#f5b942";
  const initials = name
    .trim()
    .split(/[\s-]+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("") || "?";

  return (
    <div className="relative inline-flex shrink-0 items-center justify-center">
      {crowned && (
        <Crown
          className="animate-float-crown absolute -top-4 left-1/2 h-5 w-5 -translate-x-1/2 fill-[#f5b942] text-[#ffd873] drop-shadow-[0_2px_6px_rgba(245,185,66,0.75)]"
          aria-hidden="true"
        />
      )}
      {avatarUrl ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={avatarUrl}
          alt={name}
          className={`${SIZE_CLASSES[size]} rounded-full border-2 object-cover shadow-md`}
          style={{ borderColor: crowned ? "#f5b942" : accent }}
        />
      ) : (
        <div
          className={`${SIZE_CLASSES[size]} flex items-center justify-center rounded-full border-2 font-display font-bold text-white shadow-md`}
          style={{
            borderColor: crowned ? "#f5b942" : accent,
            background: `linear-gradient(135deg, ${accent}cc 0%, #241f38 100%)`,
          }}
        >
          {initials}
        </div>
      )}
    </div>
  );
}
