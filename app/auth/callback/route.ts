import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { fetchGuildMember } from "@/lib/discord/guild";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getPublicSupabaseEnv, isSupabaseConfigured } from "@/lib/supabase/env";

const NEXT_COOKIE_NAME = "dofus_auth_next";

function sanitizeNextPath(raw: string | null | undefined): string {
  if (!raw) return "/";
  if (!raw.startsWith("/") || raw.startsWith("//")) return "/";
  if (raw.startsWith("/login") || raw.startsWith("/unauthorized") || raw.startsWith("/auth/")) {
    return "/";
  }
  return raw;
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host");
  const isLocal = process.env.NODE_ENV === "development";
  const baseUrl =
    !isLocal && forwardedHost ? `https://${forwardedHost}` : origin;

  const pendingCookies: Array<{
    name: string;
    value: string;
    options?: CookieOptions;
  }> = [];

  function redirectWithCookies(targetUrl: string): NextResponse {
    const res = NextResponse.redirect(targetUrl);
    for (const cookie of pendingCookies) {
      res.cookies.set(cookie.name, cookie.value, cookie.options);
    }
    res.cookies.set(NEXT_COOKIE_NAME, "", { path: "/", maxAge: 0 });
    return res;
  }

  try {
    if (!isSupabaseConfigured()) {
      return redirectWithCookies(`${baseUrl}/`);
    }

    if (searchParams.get("error")) {
      console.error("Discord OAuth returned error:", searchParams.get("error"));
      return redirectWithCookies(`${baseUrl}/login?error=auth_failed`);
    }

    const code = searchParams.get("code");
    if (!code) {
      return redirectWithCookies(`${baseUrl}/login?error=missing_code`);
    }

    const nextPath = sanitizeNextPath(
      searchParams.get("next") ?? request.cookies.get(NEXT_COOKIE_NAME)?.value,
    );

    const { url, anonKey } = getPublicSupabaseEnv();
    const supabase = createServerClient(url, anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const c of cookiesToSet) {
            pendingCookies.push(c);
          }
        },
      },
    });

    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (error || !data.user) {
      console.error("OAuth code exchange failed:", error?.message);
      return redirectWithCookies(`${baseUrl}/login?error=auth_failed`);
    }

    const discordId =
      (data.user.user_metadata?.provider_id as string | undefined) ||
      (data.user.user_metadata?.sub as string | undefined) ||
      data.user.identities?.find((i) => i.provider === "discord")?.id;

    if (!discordId) {
      await supabase.auth.signOut();
      return redirectWithCookies(`${baseUrl}/login?error=no_discord_id`);
    }

    const memberResult = await fetchGuildMember(discordId);

    if (memberResult.status === "not_member") {
      await supabase.auth.signOut();
      return redirectWithCookies(`${baseUrl}/unauthorized`);
    }

    if (memberResult.status === "error") {
      console.error("Guild verification failed:", memberResult.message);
      await supabase.auth.signOut();
      return redirectWithCookies(`${baseUrl}/login?error=discord_unavailable`);
    }

    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      console.error("Auth callback failed: SUPABASE_SERVICE_ROLE_KEY is missing");
      await supabase.auth.signOut();
      return redirectWithCookies(`${baseUrl}/login?error=missing_service_key`);
    }

    const adminSupabase = createAdminSupabaseClient();
    const { data: existingProfile, error: lookupError } = await adminSupabase
      .from("profiles")
      .select("id")
      .eq("discord_id", memberResult.discordId)
      .maybeSingle();

    if (lookupError) {
      console.error("Profile lookup failed:", lookupError.message);
      await supabase.auth.signOut();
      return redirectWithCookies(`${baseUrl}/login?error=profile_sync_failed`);
    }

    if (existingProfile) {
      const { error: updateError } = await adminSupabase
        .from("profiles")
        .update({
          auth_user_id: data.user.id,
          discord_username: memberResult.username,
          discord_nickname: memberResult.nickname,
          discord_avatar_url: memberResult.avatarUrl,
          is_admin: memberResult.isAdmin,
        })
        .eq("id", existingProfile.id);

      if (updateError) {
        console.error("Profile update failed:", updateError.message);
        await supabase.auth.signOut();
        return redirectWithCookies(`${baseUrl}/login?error=profile_sync_failed`);
      }
    } else {
      const { error: insertError } = await adminSupabase
        .from("profiles")
        .insert({
          auth_user_id: data.user.id,
          discord_id: memberResult.discordId,
          discord_username: memberResult.username,
          discord_nickname: memberResult.nickname,
          discord_avatar_url: memberResult.avatarUrl,
          locale: "fr",
          is_admin: memberResult.isAdmin,
        });

      if (insertError) {
        console.error("Profile insert failed:", insertError.message);
        await supabase.auth.signOut();
        return redirectWithCookies(`${baseUrl}/login?error=profile_sync_failed`);
      }
    }

    return redirectWithCookies(`${baseUrl}${nextPath}`);
  } catch (err) {
    console.error("Auth callback unexpected error:", err);
    return redirectWithCookies(`${baseUrl}/login?error=callback_error`);
  }
}
