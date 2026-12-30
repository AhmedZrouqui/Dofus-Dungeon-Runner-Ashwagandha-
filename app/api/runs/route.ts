import { NextResponse, type NextRequest } from "next/server";
import { recordRunAndEvaluate, validateScreenshot } from "@/lib/discord/run-service";
import { getSeasonCatchupStatus } from "@/lib/domain/seasons";
import { parseDuration } from "@/lib/domain/time-parser";
import {
  DOFUS_CLASS_SLUGS,
  type DofusClassSlug,
  type Dungeon,
  type Run,
  type SeasonRegistration,
  type WeeklyChallenge,
} from "@/lib/domain/types";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getCurrentAuthContext } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      {
        error:
          "Mode démo actif : connecte Supabase pour enregistrer de vraies runs.",
        isDemoMode: true,
      },
      { status: 503 },
    );
  }

  const { profile } = await getCurrentAuthContext();
  if (!profile) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Formulaire invalide." }, { status: 400 });
  }

  const file = formData.get("screenshot");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Capture de victoire requise." },
      { status: 400 },
    );
  }

  const validation = validateScreenshot(file.type, file.size);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.errorFr }, { status: 400 });
  }

  const rawTime = String(formData.get("time") ?? "");
  const durationSeconds = parseDuration(rawTime);
  if (durationSeconds === null) {
    return NextResponse.json(
      { error: "Format de temps invalide. Exemple : 04:12 ou 1:05:30." },
      { status: 400 },
    );
  }

  const turns = Number(formData.get("turns"));
  if (!Number.isInteger(turns) || turns < 1) {
    return NextResponse.json(
      { error: "Le nombre de tours doit être un entier ≥ 1." },
      { status: 400 },
    );
  }

  const rawScore = String(formData.get("score") ?? "").trim();
  const score = rawScore ? Number(rawScore) : null;
  if (score !== null && (!Number.isInteger(score) || score < 0)) {
    return NextResponse.json(
      { error: "Le score doit être un entier ≥ 0." },
      { status: 400 },
    );
  }

  const dungeonId = Number(formData.get("dungeon_id"));
  if (!Number.isInteger(dungeonId) || dungeonId < 1) {
    return NextResponse.json({ error: "Donjon invalide." }, { status: 400 });
  }

  const rawChallengeId = String(formData.get("challenge_id") ?? "").trim();
  const rawClass = String(formData.get("dofus_class") ?? "").trim();
  const dofusClass = (DOFUS_CLASS_SLUGS as readonly string[]).includes(rawClass)
    ? (rawClass as DofusClassSlug)
    : null;
  const rawNote = String(formData.get("note") ?? "").trim();
  const note = rawNote ? rawNote.slice(0, 200) : null;

  const adminSupabase = createAdminSupabaseClient();
  const { data: dungeon } = await adminSupabase
    .from("dungeons")
    .select("*")
    .eq("id", dungeonId)
    .maybeSingle();

  if (!dungeon) {
    return NextResponse.json({ error: "Donjon introuvable." }, { status: 404 });
  }

  let challenge: WeeklyChallenge | null = null;
  let effectiveClass: DofusClassSlug | null = dofusClass;
  if (rawChallengeId) {
    const { data: chData } = await adminSupabase
      .from("weekly_challenges")
      .select("*")
      .eq("id", rawChallengeId)
      .maybeSingle();
    if (chData && (chData as WeeklyChallenge).status === "active") {
      challenge = chData as WeeklyChallenge;
    }
  }

  // Enforce season subscription & locked class per season when submitting to a weekly challenge
  if (challenge) {
    const { data: seasonRegRow } = await adminSupabase
      .from("season_registrations")
      .select("*")
      .eq("season", challenge.season)
      .eq("profile_id", profile.id)
      .maybeSingle();

    if (!seasonRegRow) {
      const [seasonChallengesRes, userRunsRes] = await Promise.all([
        adminSupabase
          .from("weekly_challenges")
          .select("*")
          .eq("season", challenge.season),
        adminSupabase
          .from("runs")
          .select("id, profile_id, dungeon_id, challenge_id, duration_seconds, turns, score, created_at")
          .eq("profile_id", profile.id),
      ]);
      const catchup = getSeasonCatchupStatus({
        seasonChallenges:
          (seasonChallengesRes.data as WeeklyChallenge[] | null) ?? [],
        userRuns: (userRunsRes.data as Run[] | null) ?? [],
      });
      return NextResponse.json(
        {
          error: !catchup.canSubscribe
            ? `Valide d'abord les donjons des semaines précédentes puis inscris-toi à la Saison ${challenge.season} !`
            : `Inscris-toi d'abord à la Saison ${challenge.season} avant de soumettre ta run !`,
        },
        { status: 403 },
      );
    }

    const reg = seasonRegRow as SeasonRegistration;
    if (reg.dofus_class) {
      effectiveClass = reg.dofus_class;
    }
  }

  try {
    const imageBytes = new Uint8Array(await file.arrayBuffer());
    const result = await recordRunAndEvaluate({
      profile,
      dungeon: dungeon as Dungeon,
      challenge,
      durationSeconds,
      turns,
      score,
      dofusClass: effectiveClass,
      note,
      source: "web",
      imageBytes,
      imageMimeType: validation.mimeType,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Impossible d'enregistrer ta run.",
      },
      { status: 500 },
    );
  }
}
