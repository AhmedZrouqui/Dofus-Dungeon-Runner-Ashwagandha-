import { NextResponse, type NextRequest } from "next/server";
import { normalizeLocale } from "@/lib/i18n/dictionaries";
import { LOCALE_COOKIE_NAME } from "@/lib/i18n/server";
import { createServerSupabaseClient, getCurrentAuthContext } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function POST(request: NextRequest) {
  let body: { locale?: string } = {};
  try {
    body = (await request.json()) as { locale?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const locale = normalizeLocale(body.locale);

  if (isSupabaseConfigured()) {
    const { profile } = await getCurrentAuthContext();
    if (profile) {
      const supabase = await createServerSupabaseClient();
      await supabase
        .from("profiles")
        .update({ locale })
        .eq("id", profile.id);
    }
  }

  const response = NextResponse.json({ locale });
  response.cookies.set(LOCALE_COOKIE_NAME, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  return response;
}
