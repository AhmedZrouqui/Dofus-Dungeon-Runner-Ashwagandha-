import { NextResponse, type NextRequest } from "next/server";
import { fetchGuildMember } from "@/lib/discord/guild";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(`${origin}/`);
  }

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    return NextResponse.redirect(`${origin}/login?error=auth_failed`);
  }

  const discordId =
    (data.user.user_metadata?.provider_id as string | undefined) ||
    (data.user.user_metadata?.sub as string | undefined) ||
    data.user.identities?.find((i) => i.provider === "discord")?.id;

  if (!discordId) {
    await supabase.auth.signOut();
    return NextResponse.redirect(`${origin}/login?error=no_discord_id`);
  }

  const memberResult = await fetchGuildMember(discordId);

  if (memberResult.status === "not_member") {
    await supabase.auth.signOut();
    return NextResponse.redirect(`${origin}/unauthorized`);
  }

  if (memberResult.status === "error") {
    console.error("Guild verification failed:", memberResult.message);
    await supabase.auth.signOut();
    return NextResponse.redirect(`${origin}/login?error=discord_unavailable`);
  }

  const adminSupabase = createAdminSupabaseClient();
  const { data: existingProfile } = await adminSupabase
    .from("profiles")
    .select("id")
    .eq("discord_id", memberResult.discordId)
    .maybeSingle();

  if (existingProfile) {
    await adminSupabase
      .from("profiles")
      .update({
        auth_user_id: data.user.id,
        discord_username: memberResult.username,
        discord_nickname: memberResult.nickname,
        discord_avatar_url: memberResult.avatarUrl,
        is_admin: memberResult.isAdmin,
      })
      .eq("id", existingProfile.id);
  } else {
    await adminSupabase.from("profiles").insert({
      auth_user_id: data.user.id,
      discord_id: memberResult.discordId,
      discord_username: memberResult.username,
      discord_nickname: memberResult.nickname,
      discord_avatar_url: memberResult.avatarUrl,
      locale: "fr",
      is_admin: memberResult.isAdmin,
    });
  }

  return NextResponse.redirect(`${origin}/`);
}
