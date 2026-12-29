import { NextResponse, type NextRequest } from "next/server";
import { runWeeklyRollover } from "@/lib/discord/rollover-service";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentAuthContext } from "@/lib/supabase/server";

async function handleRollover(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Mode démo actif : configure Supabase." },
      { status: 503 },
    );
  }

  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization");
  let isCron = false;
  let adminProfileId: string | null = null;

  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    isCron = true;
  } else {
    const { profile } = await getCurrentAuthContext();
    if (profile?.is_admin) {
      adminProfileId = profile.id;
    }
  }

  if (!isCron && !adminProfileId) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const force =
    Boolean(adminProfileId) &&
    new URL(request.url).searchParams.get("force") === "1";

  try {
    const result = await runWeeklyRollover({
      force,
      createdByProfileId: adminProfileId,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("Weekly rollover failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Rollover failed" },
      { status: 500 },
    );
  }
}

export async function GET(request: NextRequest) {
  return handleRollover(request);
}

export async function POST(request: NextRequest) {
  return handleRollover(request);
}
