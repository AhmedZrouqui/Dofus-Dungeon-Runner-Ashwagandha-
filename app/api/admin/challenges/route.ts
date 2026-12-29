import { NextResponse, type NextRequest } from "next/server";
import { syncChallengeAnnouncement } from "@/lib/discord/announcement-sync";
import { sendChallengeLaunchedWebhook } from "@/lib/discord/webhooks";
import type { Dungeon, RankingMode, WeeklyChallenge } from "@/lib/domain/types";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getCurrentAuthContext } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

const VALID_MODES: RankingMode[] = ["time", "turns", "score"];

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Mode démo actif : configure Supabase pour lancer un défi." },
      { status: 503 },
    );
  }

  const { profile } = await getCurrentAuthContext();
  if (!profile || !profile.is_admin) {
    return NextResponse.json({ error: "Réservé aux admins" }, { status: 403 });
  }

  let body: {
    dungeon_id?: number;
    season?: number;
    week_number?: number;
    title_fr?: string;
    title_en?: string;
    twist_fr?: string | null;
    twist_en?: string | null;
    ranking_mode?: string;
    ends_at?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const dungeonId = Number(body.dungeon_id);
  const season = Number(body.season ?? 1);
  const weekNumber = Number(body.week_number ?? 1);
  const titleFr = body.title_fr?.trim() ?? "";
  const titleEn = body.title_en?.trim() || titleFr;
  const rankingMode = VALID_MODES.includes(body.ranking_mode as RankingMode)
    ? (body.ranking_mode as RankingMode)
    : "score";
  const endsAt = body.ends_at ? new Date(body.ends_at) : null;

  if (!Number.isInteger(dungeonId) || dungeonId < 1 || !titleFr || !endsAt || Number.isNaN(endsAt.getTime())) {
    return NextResponse.json(
      { error: "Champs requis manquants ou invalides." },
      { status: 400 },
    );
  }

  if (endsAt.getTime() <= Date.now()) {
    return NextResponse.json(
      { error: "La date de fin doit être dans le futur." },
      { status: 400 },
    );
  }

  const adminSupabase = createAdminSupabaseClient();
  const { data: dungeon } = await adminSupabase
    .from("dungeons")
    .select("*")
    .eq("id", dungeonId)
    .maybeSingle();

  if (!dungeon) {
    return NextResponse.json({ error: "Donjon introuvable" }, { status: 404 });
  }

  const { data: created, error } = await adminSupabase
    .from("weekly_challenges")
    .insert({
      season,
      week_number: weekNumber,
      dungeon_id: dungeonId,
      title_fr: titleFr,
      title_en: titleEn,
      twist_fr: body.twist_fr?.trim() || null,
      twist_en: body.twist_en?.trim() || null,
      ranking_mode: rankingMode,
      starts_at: new Date().toISOString(),
      ends_at: endsAt.toISOString(),
      status: "active",
      created_by: profile.id,
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "Un défi est déjà actif. Clôture-le avant d'en lancer un nouveau !" },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const messageId = await sendChallengeLaunchedWebhook(
    created as WeeklyChallenge,
    dungeon as Dungeon,
  );

  if (messageId) {
    await adminSupabase
      .from("weekly_challenges")
      .update({ discord_message_id: messageId })
      .eq("id", created.id);
    (created as WeeklyChallenge).discord_message_id = messageId;
  }

  return NextResponse.json({ challenge: created }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Mode démo actif : configure Supabase pour modifier un défi." },
      { status: 503 },
    );
  }

  const { profile } = await getCurrentAuthContext();
  if (!profile || !profile.is_admin) {
    return NextResponse.json({ error: "Réservé aux admins" }, { status: 403 });
  }

  let body: {
    id?: string;
    title_fr?: string;
    title_en?: string;
    twist_fr?: string | null;
    twist_en?: string | null;
    ranking_mode?: string;
    ends_at?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body.id) {
    return NextResponse.json({ error: "ID de défi requis" }, { status: 400 });
  }

  const updates: Record<string, unknown> = {};
  if (body.title_fr?.trim()) updates.title_fr = body.title_fr.trim();
  if (body.title_en?.trim()) updates.title_en = body.title_en.trim();
  if (body.twist_fr !== undefined) updates.twist_fr = body.twist_fr?.trim() || null;
  if (body.twist_en !== undefined) updates.twist_en = body.twist_en?.trim() || null;
  if (body.ranking_mode && VALID_MODES.includes(body.ranking_mode as RankingMode)) {
    updates.ranking_mode = body.ranking_mode;
  }
  if (body.ends_at) {
    const dt = new Date(body.ends_at);
    if (!Number.isNaN(dt.getTime())) {
      updates.ends_at = dt.toISOString();
    }
  }

  const adminSupabase = createAdminSupabaseClient();
  const { data: updated, error } = await adminSupabase
    .from("weekly_challenges")
    .update(updates)
    .eq("id", body.id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  void syncChallengeAnnouncement(updated.id);

  return NextResponse.json({ challenge: updated });
}
