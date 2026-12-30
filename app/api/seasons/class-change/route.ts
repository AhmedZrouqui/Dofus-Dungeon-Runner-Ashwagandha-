import { NextResponse, type NextRequest } from "next/server";
import {
  DOFUS_CLASS_SLUGS,
  type DofusClassSlug,
  type Season,
  type SeasonRegistration,
} from "@/lib/domain/types";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentAuthContext } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Mode démo actif : configure Supabase." },
      { status: 503 },
    );
  }

  const { profile } = await getCurrentAuthContext();
  if (!profile) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  let body: { to_name?: string; to_class?: string; reason?: string };
  try {
    body = (await request.json()) as {
      to_name?: string;
      to_class?: string;
      reason?: string;
    };
  } catch {
    return NextResponse.json({ error: "JSON invalide." }, { status: 400 });
  }

  const toName = (body.to_name ?? "").trim().slice(0, 64);
  if (!toName) {
    return NextResponse.json(
      { error: "Entre ton nouveau pseudo en jeu." },
      { status: 400 },
    );
  }

  const rawClass = (body.to_class ?? "").trim();
  if (!(DOFUS_CLASS_SLUGS as readonly string[]).includes(rawClass)) {
    return NextResponse.json(
      { error: "Choisis une classe Dofus valide." },
      { status: 400 },
    );
  }
  const toClass = rawClass as DofusClassSlug;
  const reason = (body.reason ?? "").trim().slice(0, 300) || null;

  const adminSupabase = createAdminSupabaseClient();

  const { data: activeSeasonRow } = await adminSupabase
    .from("seasons")
    .select("*")
    .eq("status", "active")
    .maybeSingle();

  if (!activeSeasonRow) {
    return NextResponse.json(
      { error: "Aucune saison active." },
      { status: 404 },
    );
  }
  const activeSeason = activeSeasonRow as Season;

  const { data: regRow } = await adminSupabase
    .from("season_registrations")
    .select("*")
    .eq("season", activeSeason.season)
    .eq("profile_id", profile.id)
    .maybeSingle();

  if (!regRow) {
    return NextResponse.json(
      { error: "Inscris-toi d'abord à la saison avant de demander un changement." },
      { status: 400 },
    );
  }
  const registration = regRow as SeasonRegistration;

  if (registration.class_change_used) {
    return NextResponse.json(
      {
        error:
          "Tu as déjà utilisé ton unique changement de classe pour cette saison.",
      },
      { status: 403 },
    );
  }

  const { data: existingPending } = await adminSupabase
    .from("season_class_change_requests")
    .select("id")
    .eq("season", activeSeason.season)
    .eq("profile_id", profile.id)
    .eq("status", "pending")
    .maybeSingle();

  if (existingPending) {
    return NextResponse.json(
      { error: "Tu as déjà une demande en attente d'approbation par un admin." },
      { status: 409 },
    );
  }

  const { data: created, error: insertError } = await adminSupabase
    .from("season_class_change_requests")
    .insert({
      season: activeSeason.season,
      profile_id: profile.id,
      from_name: registration.dofus_name,
      from_class: registration.dofus_class,
      to_name: toName,
      to_class: toClass,
      reason,
      status: "pending",
    })
    .select("*")
    .single();

  if (insertError) {
    return NextResponse.json(
      { error: `Impossible d'envoyer la demande : ${insertError.message}` },
      { status: 500 },
    );
  }

  return NextResponse.json({ request: created }, { status: 201 });
}
