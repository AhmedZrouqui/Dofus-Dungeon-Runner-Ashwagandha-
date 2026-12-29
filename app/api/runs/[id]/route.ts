import { NextResponse, type NextRequest } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getCurrentAuthContext } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ deleted: true, isDemoMode: true });
  }

  const { profile } = await getCurrentAuthContext();
  if (!profile) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const adminSupabase = createAdminSupabaseClient();
  const { data: run } = await adminSupabase
    .from("runs")
    .select("id, profile_id, screenshot_path")
    .eq("id", id)
    .maybeSingle();

  if (!run) {
    return NextResponse.json({ error: "Run introuvable" }, { status: 404 });
  }

  if (run.profile_id !== profile.id && !profile.is_admin) {
    return NextResponse.json({ error: "Interdit" }, { status: 403 });
  }

  const { error } = await adminSupabase.from("runs").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (
    run.screenshot_path &&
    !run.screenshot_path.startsWith("http://") &&
    !run.screenshot_path.startsWith("https://")
  ) {
    await adminSupabase.storage
      .from("run-screenshots")
      .remove([run.screenshot_path]);
  }

  return NextResponse.json({ deleted: true });
}
