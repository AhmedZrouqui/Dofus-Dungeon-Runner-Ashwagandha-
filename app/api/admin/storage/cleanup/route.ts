import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getCurrentAuthContext } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

const SIXTY_DAYS_MS = 60 * 24 * 60 * 60 * 1000;

export async function POST() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Mode démo actif : configure Supabase." },
      { status: 503 },
    );
  }

  const { profile } = await getCurrentAuthContext();
  if (!profile || !profile.is_admin) {
    return NextResponse.json({ error: "Réservé aux admins" }, { status: 403 });
  }

  const adminSupabase = createAdminSupabaseClient();
  const cutoffIso = new Date(Date.now() - SIXTY_DAYS_MS).toISOString();

  const { data: oldChallenges } = await adminSupabase
    .from("weekly_challenges")
    .select("id")
    .eq("status", "closed")
    .lt("ends_at", cutoffIso);

  const challengeIds = (
    (oldChallenges as Array<{ id: string }> | null) ?? []
  ).map((c) => c.id);

  if (challengeIds.length === 0) {
    return NextResponse.json({ deletedCount: 0 });
  }

  const { data: runsData } = await adminSupabase
    .from("runs")
    .select("id, screenshot_path")
    .in("challenge_id", challengeIds)
    .neq("screenshot_path", "");

  const targets = (
    (runsData as Array<{ id: string; screenshot_path: string }> | null) ?? []
  ).filter(
    (r) =>
      r.screenshot_path &&
      !r.screenshot_path.startsWith("http://") &&
      !r.screenshot_path.startsWith("https://"),
  );

  if (targets.length === 0) {
    return NextResponse.json({ deletedCount: 0 });
  }

  const paths = targets.map((t) => t.screenshot_path);
  const { error: removeError } = await adminSupabase.storage
    .from("run-screenshots")
    .remove(paths);

  if (removeError) {
    return NextResponse.json({ error: removeError.message }, { status: 500 });
  }

  const ids = targets.map((t) => t.id);
  await adminSupabase
    .from("runs")
    .update({ screenshot_path: "" })
    .in("id", ids);

  return NextResponse.json({ deletedCount: targets.length });
}
