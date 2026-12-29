import { NextResponse, type NextRequest } from "next/server";
import { getDofusClassName } from "@/lib/data/classes";
import { syncChallengeAnnouncement } from "@/lib/discord/announcement-sync";
import { DOFUS_CLASS_SLUGS, type DofusClassSlug } from "@/lib/domain/types";
import { createServerSupabaseClient, getCurrentAuthContext } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id: challengeId } = await context.params;

  let body: { dofus_name?: string; dofus_class?: string } = {};
  try {
    const text = await request.text();
    if (text.trim()) {
      body = JSON.parse(text) as { dofus_name?: string; dofus_class?: string };
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const dofusName = body.dofus_name?.trim() || null;
  if (dofusName && (dofusName.length < 2 || dofusName.length > 30)) {
    return NextResponse.json(
      { error: "Le nom du personnage doit faire entre 2 et 30 caractères." },
      { status: 400 },
    );
  }

  const rawClass = body.dofus_class?.trim() || null;
  let dofusClass: DofusClassSlug | null = null;
  if (rawClass) {
    if (!(DOFUS_CLASS_SLUGS as readonly string[]).includes(rawClass)) {
      return NextResponse.json({ error: "Classe Dofus invalide." }, { status: 400 });
    }
    dofusClass = rawClass as DofusClassSlug;
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      joined: true,
      dofus_name: dofusName,
      dofus_class: dofusClass,
      isDemoMode: true,
    });
  }

  const { profile } = await getCurrentAuthContext();
  if (!profile) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const finalName = dofusName ?? profile.dofus_name;
  const finalClass = dofusClass ?? profile.dofus_class;

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("challenge_participants").upsert(
    {
      challenge_id: challengeId,
      profile_id: profile.id,
      dofus_name: finalName,
      dofus_class: finalClass,
    },
    { onConflict: "challenge_id,profile_id" },
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // If the user hasn't set a default profile name/class yet, remember their first choice
  if ((!profile.dofus_name && finalName) || (!profile.dofus_class && finalClass)) {
    await supabase
      .from("profiles")
      .update({
        dofus_name: profile.dofus_name ?? finalName,
        dofus_class: profile.dofus_class ?? finalClass,
      })
      .eq("id", profile.id);
  }

  void syncChallengeAnnouncement(challengeId, {
    name: finalName || profile.discord_nickname,
    classNameFr: getDofusClassName(finalClass, "fr"),
  });

  return NextResponse.json({
    joined: true,
    dofus_name: finalName,
    dofus_class: finalClass,
  });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id: challengeId } = await context.params;
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ joined: false, isDemoMode: true });
  }

  const { profile } = await getCurrentAuthContext();
  if (!profile) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("challenge_participants")
    .delete()
    .eq("challenge_id", challengeId)
    .eq("profile_id", profile.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  void syncChallengeAnnouncement(challengeId);

  return NextResponse.json({ joined: false });
}
