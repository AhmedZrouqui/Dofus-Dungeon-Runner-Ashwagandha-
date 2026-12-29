"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

interface ScreenshotLightboxProps {
  imageUrl: string | null;
  caption?: string;
  onClose: () => void;
}

export function ScreenshotLightbox({
  imageUrl,
  caption,
  onClose,
}: ScreenshotLightboxProps) {
  useEffect(() => {
    if (!imageUrl) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [imageUrl, onClose]);

  if (!imageUrl) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="game-card animate-pop-in relative max-h-[90vh] w-full max-w-4xl overflow-hidden p-3"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="game-btn game-btn-ghost absolute right-4 top-4 z-10 h-10 w-10 rounded-full p-0"
          aria-label="Fermer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex max-h-[75vh] items-center justify-center overflow-hidden rounded-xl bg-[#0e0c16]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl}
            alt={caption ?? "Capture de victoire"}
            className="max-h-[75vh] w-auto object-contain"
          />
        </div>

        {caption && (
          <p className="mt-3 text-center text-sm font-bold text-[#e5dcf7]">
            {caption}
          </p>
        )}
      </div>
    </div>
  );
}
