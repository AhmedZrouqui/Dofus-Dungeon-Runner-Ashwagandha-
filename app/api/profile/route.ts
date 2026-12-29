import { NextResponse, type NextRequest } from "next/server";
import { DOFUS_CLASS_SLUGS, type DofusClassSlug } from "@/lib/domain/types";
import { normalizeLocale } from "@/lib/i18n/dictionaries";
import { LOCALE_COOKIE_NAME } from "@/lib/i18n/server";
import { createServerSupabaseClient, getCurrentAuthContext } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function PATCH(request: NextRequest) {
  let body: {
    dofus_name?: string;
    dofus_class?: string;
    dofus_server?: string | null;
    locale?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const dofusName = body.dofus_name?.trim() ?? "";
  if (dofusName.length < 2 || dofusName.length > 30) {
    return NextResponse.json(
      { error: "Le nom du personnage doit faire entre 2 et 30 caractères." },
      { status: 400 },
    );
  }

  const dofusClass = body.dofus_class;
  if (
    !dofusClass ||
    !(DOFUS_CLASS_SLUGS as readonly string[]).includes(dofusClass)
  ) {
    return NextResponse.json(
      { error: "Classe Dofus invalide." },
      { status: 400 },
    );
  }

  const dofusServer = body.dofus_server?.trim() || null;
  if (dofusServer && dofusServer.length > 40) {
    return NextResponse.json(
      { error: "Nom de serveur trop long (40 max)." },
      { status: 400 },
    );
  }

  const locale = normalizeLocale(body.locale);

  if (!isSupabaseConfigured()) {
    const response = NextResponse.json({
      profile: {
        dofus_name: dofusName,
        dofus_class: dofusClass as DofusClassSlug,
        dofus_server: dofusServer,
        locale,
      },
      isDemoMode: true,
    });
    response.cookies.set(LOCALE_COOKIE_NAME, locale, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
    return response;
  }

  const { profile } = await getCurrentAuthContext();
  if (!profile) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const supabase = await createServerSupabaseClient();
  const { data: updated, error } = await supabase
    .from("profiles")
    .update({
      dofus_name: dofusName,
      dofus_class: dofusClass,
      dofus_server: dofusServer,
      locale,
    })
    .eq("id", profile.id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const response = NextResponse.json({ profile: updated });
  response.cookies.set(LOCALE_COOKIE_NAME, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  return response;
}
