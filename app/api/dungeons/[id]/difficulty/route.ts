import { NextResponse, type NextRequest } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentAuthContext } from "@/lib/supabase/server";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const dungeonId = Number(id);
  if (!Number.isInteger(dungeonId) || dungeonId < 1) {
    return NextResponse.json({ error: "Donjon invalide" }, { status: 400 });
  }

  let body: { difficulty?: number | null };
  try {
    body = (await request.json()) as { difficulty?: number | null };
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const raw = body.difficulty;
  let difficulty: number | null = null;
  if (raw !== null && raw !== undefined) {
    const parsed = Number(raw);
    if (
      !Number.isInteger(parsed) ||
      !((parsed >= 1 && parsed <= 10) || parsed === 100)
    ) {
      return NextResponse.json(
        { error: "La difficulté doit être entre 1 et 10, 100 (IMPOSSIBLE) ou null." },
        { status: 400 },
      );
    }
    difficulty = parsed;
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ id: dungeonId, difficulty, isDemoMode: true });
  }

  const { profile } = await getCurrentAuthContext();
  if (!profile || !profile.is_admin) {
    return NextResponse.json({ error: "Réservé aux admins" }, { status: 403 });
  }

  const adminSupabase = createAdminSupabaseClient();
  const { data, error } = await adminSupabase
    .from("dungeons")
    .update({ difficulty })
    .eq("id", dungeonId)
    .select("id, difficulty")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data);
}
