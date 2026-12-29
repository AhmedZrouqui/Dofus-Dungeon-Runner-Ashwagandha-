import { NextResponse, type NextRequest } from "next/server";
import { REACTION_EMOJIS, type ReactionEmoji } from "@/lib/domain/types";
import { createServerSupabaseClient, getCurrentAuthContext } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id: runId } = await context.params;

  let body: { emoji?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const emoji = body.emoji;
  if (!emoji || !(REACTION_EMOJIS as readonly string[]).includes(emoji)) {
    return NextResponse.json({ error: "Emoji non autorisé" }, { status: 400 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ toggled: true, emoji, isDemoMode: true });
  }

  const { profile } = await getCurrentAuthContext();
  if (!profile) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: existing } = await supabase
    .from("run_reactions")
    .select("run_id")
    .eq("run_id", runId)
    .eq("profile_id", profile.id)
    .eq("emoji", emoji as ReactionEmoji)
    .maybeSingle();

  if (existing) {
    await supabase
      .from("run_reactions")
      .delete()
      .eq("run_id", runId)
      .eq("profile_id", profile.id)
      .eq("emoji", emoji);
    return NextResponse.json({ active: false, emoji });
  }

  const { error } = await supabase.from("run_reactions").insert({
    run_id: runId,
    profile_id: profile.id,
    emoji,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ active: true, emoji });
}
