import { NextResponse, type NextRequest } from "next/server";
import { syncChallengeAnnouncement } from "@/lib/discord/announcement-sync";
import {
  commitImportedRuns,
  type CommitImportItem,
} from "@/lib/discord/channel-import";
import { DOFUS_CLASS_SLUGS, type DofusClassSlug, type Dungeon, type WeeklyChallenge } from "@/lib/domain/types";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentAuthContext } from "@/lib/supabase/server";

export const maxDuration = 60;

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

  let body: { challengeId?: string; items?: CommitImportItem[] };
  try {
    body = (await request.json()) as {
      challengeId?: string;
      items?: CommitImportItem[];
    };
  } catch {
    return NextResponse.json({ error: "Requête JSON invalide." }, { status: 400 });
  }

  const challengeId = body.challengeId?.trim();
  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (!challengeId || rawItems.length === 0) {
    return NextResponse.json(
      { error: "Sélectionne au moins une run à importer." },
      { status: 400 },
    );
  }

  const supabase = createAdminSupabaseClient();
  const { data: challengeRow } = await supabase
    .from("weekly_challenges")
    .select("*")
    .eq("id", challengeId)
    .maybeSingle();

  if (!challengeRow || (challengeRow as WeeklyChallenge).status !== "active") {
    return NextResponse.json(
      { error: "Défi actif introuvable." },
      { status: 404 },
    );
  }
  const challenge = challengeRow as WeeklyChallenge;

  const { data: dungeonRow } = await supabase
    .from("dungeons")
    .select("*")
    .eq("id", challenge.dungeon_id)
    .maybeSingle();

  if (!dungeonRow) {
    return NextResponse.json(
      { error: "Donjon introuvable." },
      { status: 404 },
    );
  }
  const dungeon = dungeonRow as Dungeon;

  const sanitizedItems: CommitImportItem[] = rawItems.slice(0, 50).map((item) => ({
    key: String(item.key ?? ""),
    messageTimestamp: String(item.messageTimestamp ?? new Date().toISOString()),
    discordUser: {
      id: String(item.discordUser?.id ?? ""),
      username: String(item.discordUser?.username ?? ""),
      global_name: item.discordUser?.global_name ?? null,
      nickname: String(item.discordUser?.nickname ?? item.discordUser?.username ?? "Aventurier"),
      avatar: item.discordUser?.avatar ?? null,
    },
    dofusName: String(item.dofusName ?? "").trim().slice(0, 64),
    dofusClass:
      typeof item.dofusClass === "string" &&
      (DOFUS_CLASS_SLUGS as readonly string[]).includes(item.dofusClass)
        ? (item.dofusClass as DofusClassSlug)
        : null,
    durationSeconds: Number(item.durationSeconds),
    turns: Number(item.turns),
    proofImageUrl: String(item.proofImageUrl ?? ""),
    proofMimeType: String(item.proofMimeType ?? "image/png"),
  }));

  try {
    const result = await commitImportedRuns({
      challenge,
      dungeon,
      items: sanitizedItems,
    });

    if (result.imported.length > 0) {
      await syncChallengeAnnouncement(challenge.id).catch((err) => {
        console.warn("Failed syncing announcement after import:", err);
      });
    }

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    console.error("Discord import commit failed:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Impossible d'importer les runs.",
      },
      { status: 500 },
    );
  }
}
