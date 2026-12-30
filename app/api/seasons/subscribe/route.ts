import { NextResponse, type NextRequest } from "next/server";
import { getDofusClassName } from "@/lib/data/classes";
import { syncChallengeAnnouncement } from "@/lib/discord/announcement-sync";
import { getSeasonCatchupStatus } from "@/lib/domain/seasons";
import {
  DOFUS_CLASS_SLUGS,
  type DofusClassSlug,
  type Run,
  type Season,
  type WeeklyChallenge,
} from "@/lib/domain/types";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentAuthContext } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Mode démo actif : configure Supabase pour t'inscrire à la saison." },
      { status: 503 },
    );
  }

  const { profile } = await getCurrentAuthContext();
  if (!profile) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  let body: { dofus_name?: string; dofus_class?: string };
  try {
    body = (await request.json()) as { dofus_name?: string; dofus_class?: string };
  } catch {
    return NextResponse.json({ error: "JSON invalide." }, { status: 400 });
  }

  const dofusName = (body.dofus_name ?? "").trim().slice(0, 64);
  if (!dofusName) {
    return NextResponse.json(
      { error: "Entre ton pseudo en jeu (Dofus)." },
      { status: 400 },
    );
  }

  const rawClass = (body.dofus_class ?? "").trim();
  if (!(DOFUS_CLASS_SLUGS as readonly string[]).includes(rawClass)) {
    return NextResponse.json(
      { error: "Choisis une classe Dofus valide." },
      { status: 400 },
    );
  }
  const dofusClass = rawClass as DofusClassSlug;

  const adminSupabase = createAdminSupabaseClient();

  // Resolve active season (create Season 1 if missing)
  let { data: activeSeasonRow } = await adminSupabase
    .from("seasons")
    .select("*")
    .eq("status", "active")
    .maybeSingle();

  if (!activeSeasonRow) {
    const { data: createdSeason } = await adminSupabase
      .from("seasons")
      .insert({
        season: 1,
        title_fr: "Saison 1",
        title_en: "Season 1",
        status: "active",
      })
      .select("*")
      .single();
    activeSeasonRow = createdSeason;
  }

  const activeSeason = activeSeasonRow as Season;

  // Reject if already registered for this season
  const { data: existingReg } = await adminSupabase
    .from("season_registrations")
    .select("*")
    .eq("season", activeSeason.season)
    .eq("profile_id", profile.id)
    .maybeSingle();

  if (existingReg) {
    return NextResponse.json(
      {
        error:
          "Tu es déjà inscrit à cette saison ! Utilise la demande de changement de classe (1 fois par saison) si besoin.",
      },
      { status: 409 },
    );
  }

  // Enforce catch-up rule: user must have cleared all closed weeks of this season
  const [seasonChallengesRes, userRunsRes] = await Promise.all([
    adminSupabase
      .from("weekly_challenges")
      .select("*")
      .eq("season", activeSeason.season),
    adminSupabase
      .from("runs")
      .select("id, profile_id, dungeon_id, challenge_id, duration_seconds, turns, score, created_at")
      .eq("profile_id", profile.id),
  ]);

  const seasonChallenges = (seasonChallengesRes.data as WeeklyChallenge[] | null) ?? [];
  const userRuns = (userRunsRes.data as Run[] | null) ?? [];

  const catchup = getSeasonCatchupStatus({
    seasonChallenges,
    userRuns,
  });

  if (!catchup.canSubscribe) {
    return NextResponse.json(
      {
        error:
          "Valide d'abord tous les donjons des semaines précédentes de la saison avant de t'inscrire !",
        missingWeekIds: catchup.missingWeeks.map((w) => w.id),
      },
      { status: 400 },
    );
  }

  const { data: inserted, error: insertError } = await adminSupabase
    .from("season_registrations")
    .insert({
      season: activeSeason.season,
      profile_id: profile.id,
      dofus_name: dofusName,
      dofus_class: dofusClass,
      class_change_used: false,
    })
    .select("*")
    .single();

  if (insertError) {
    return NextResponse.json(
      { error: `Impossible de t'inscrire : ${insertError.message}` },
      { status: 500 },
    );
  }

  // Fill empty profile defaults cleanly
  const profileUpdates: { dofus_name?: string; dofus_class?: DofusClassSlug } = {};
  if (!profile.dofus_name) profileUpdates.dofus_name = dofusName;
  if (!profile.dofus_class) profileUpdates.dofus_class = dofusClass;
  if (Object.keys(profileUpdates).length > 0) {
    await adminSupabase
      .from("profiles")
      .update(profileUpdates)
      .eq("id", profile.id);
  }

  // Auto-add to active week's roster + sync Discord announcement
  const activeChallenge = seasonChallenges.find((c) => c.status === "active") ?? null;
  if (activeChallenge) {
    await adminSupabase.from("challenge_participants").upsert(
      {
        challenge_id: activeChallenge.id,
        profile_id: profile.id,
        dofus_name: dofusName,
        dofus_class: dofusClass,
      },
      { onConflict: "challenge_id,profile_id" },
    );

    void syncChallengeAnnouncement(activeChallenge.id, {
      name: dofusName,
      classNameFr: getDofusClassName(dofusClass, "fr"),
    });
  }

  return NextResponse.json({ registration: inserted }, { status: 201 });
}
