import { NextResponse, type NextRequest } from "next/server";
import type { SeasonClassChangeRequest, WeeklyChallenge } from "@/lib/domain/types";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentAuthContext } from "@/lib/supabase/server";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Mode démo actif : configure Supabase." },
      { status: 503 },
    );
  }

  const { profile } = await getCurrentAuthContext();
  if (!profile?.is_admin) {
    return NextResponse.json({ error: "Réservé aux admins" }, { status: 403 });
  }

  const { id } = await context.params;
  let body: { action?: "approve" | "reject" };
  try {
    body = (await request.json()) as { action?: "approve" | "reject" };
  } catch {
    return NextResponse.json({ error: "JSON invalide." }, { status: 400 });
  }

  if (body.action !== "approve" && body.action !== "reject") {
    return NextResponse.json({ error: "Action invalide." }, { status: 400 });
  }

  const adminSupabase = createAdminSupabaseClient();
  const { data: reqRow } = await adminSupabase
    .from("season_class_change_requests")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!reqRow) {
    return NextResponse.json({ error: "Demande introuvable." }, { status: 404 });
  }
  const changeReq = reqRow as SeasonClassChangeRequest;

  if (changeReq.status !== "pending") {
    return NextResponse.json(
      { error: "Cette demande a déjà été traitée." },
      { status: 409 },
    );
  }

  const nowIso = new Date().toISOString();

  if (body.action === "approve") {
    // Update season registration and lock class_change_used = true
    const { error: regErr } = await adminSupabase
      .from("season_registrations")
      .update({
        dofus_name: changeReq.to_name,
        dofus_class: changeReq.to_class,
        class_change_used: true,
        updated_at: nowIso,
      })
      .eq("season", changeReq.season)
      .eq("profile_id", changeReq.profile_id);

    if (regErr) {
      return NextResponse.json(
        { error: `Erreur mise à jour saison : ${regErr.message}` },
        { status: 500 },
      );
    }

    // Keep profile & active challenge roster in sync
    await adminSupabase
      .from("profiles")
      .update({
        dofus_name: changeReq.to_name,
        dofus_class: changeReq.to_class,
      })
      .eq("id", changeReq.profile_id);

    const { data: activeChallenge } = await adminSupabase
      .from("weekly_challenges")
      .select("id")
      .eq("season", changeReq.season)
      .eq("status", "active")
      .maybeSingle();

    if (activeChallenge) {
      await adminSupabase
        .from("challenge_participants")
        .update({
          dofus_name: changeReq.to_name,
          dofus_class: changeReq.to_class,
        })
        .eq("challenge_id", (activeChallenge as Pick<WeeklyChallenge, "id">).id)
        .eq("profile_id", changeReq.profile_id);
    }
  }

  const { data: updated, error: updateErr } = await adminSupabase
    .from("season_class_change_requests")
    .update({
      status: body.action === "approve" ? "approved" : "rejected",
      reviewed_by: profile.id,
      reviewed_at: nowIso,
    })
    .eq("id", id)
    .select("*")
    .single();

  if (updateErr) {
    return NextResponse.json(
      { error: `Erreur mise à jour demande : ${updateErr.message}` },
      { status: 500 },
    );
  }

  return NextResponse.json({ request: updated });
}
