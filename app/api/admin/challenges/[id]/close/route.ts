import { NextResponse, type NextRequest } from "next/server";
import { closeChallengeAndNotify } from "@/lib/discord/rollover-service";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentAuthContext } from "@/lib/supabase/server";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id: challengeId } = await context.params;
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Mode démo actif : configure Supabase pour clôturer la semaine." },
      { status: 503 },
    );
  }

  const { profile } = await getCurrentAuthContext();
  if (!profile || !profile.is_admin) {
    return NextResponse.json({ error: "Réservé aux admins" }, { status: 403 });
  }

  try {
    const result = await closeChallengeAndNotify(challengeId);
    if (result.alreadyClosed) {
      return NextResponse.json({ error: "Déjà clôturé" }, { status: 409 });
    }
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur serveur";
    const status = message === "Défi introuvable" ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
