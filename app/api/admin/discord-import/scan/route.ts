import { NextResponse, type NextRequest } from "next/server";
import { isGeminiConfigured } from "@/lib/ai/gemini-screenshot";
import {
  scanDiscordChannelForChallenge,
  type ImportWindow,
} from "@/lib/discord/channel-import";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentAuthContext } from "@/lib/supabase/server";

export const maxDuration = 60;

const ALLOWED_WINDOWS = new Set<ImportWindow>(["challenge", "7d", "14d"]);

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase n'est pas configuré." },
      { status: 503 },
    );
  }

  const { profile } = await getCurrentAuthContext();
  if (!profile?.is_admin) {
    return NextResponse.json({ error: "Accès réservé aux admins." }, { status: 403 });
  }

  if (!isGeminiConfigured()) {
    return NextResponse.json(
      {
        error:
          "GEMINI_API_KEY manquante : configure ta clé Gemini pour analyser les captures.",
      },
      { status: 400 },
    );
  }

  if (!process.env.DISCORD_BOT_TOKEN?.trim()) {
    return NextResponse.json(
      { error: "DISCORD_BOT_TOKEN manquant." },
      { status: 400 },
    );
  }

  let body: { channelId?: string; window?: string };
  try {
    body = (await request.json()) as { channelId?: string; window?: string };
  } catch {
    return NextResponse.json({ error: "Requête JSON invalide." }, { status: 400 });
  }

  const channelId = (
    body.channelId?.trim() ||
    process.env.DISCORD_SUBMISSIONS_CHANNEL_ID?.trim() ||
    ""
  ).trim();

  if (!/^\d{15,22}$/.test(channelId)) {
    return NextResponse.json(
      { error: "ID de salon Discord invalide (15 à 22 chiffres)." },
      { status: 400 },
    );
  }

  const window: ImportWindow = ALLOWED_WINDOWS.has(body.window as ImportWindow)
    ? (body.window as ImportWindow)
    : "challenge";

  try {
    const result = await scanDiscordChannelForChallenge({
      channelId,
      window,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    console.error("Discord channel scan failed:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Impossible de scanner le salon Discord.",
      },
      { status: 500 },
    );
  }
}
