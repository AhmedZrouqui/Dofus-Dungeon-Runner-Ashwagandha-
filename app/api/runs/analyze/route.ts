import { NextResponse, type NextRequest } from "next/server";
import {
  analyzeDofusScreenshot,
  GeminiApiError,
  isGeminiConfigured,
} from "@/lib/ai/gemini-screenshot";
import { validateScreenshot } from "@/lib/discord/run-service";
import type { ExpectedDungeonTarget } from "@/lib/domain/screenshot-analysis";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentAuthContext } from "@/lib/supabase/server";

export const maxDuration = 30;

export async function POST(request: NextRequest) {
  const supabaseReady = isSupabaseConfigured();

  if (supabaseReady) {
    const { profile } = await getCurrentAuthContext();
    if (!profile) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
    }
  }

  if (!isGeminiConfigured()) {
    return NextResponse.json({ configured: false, analysis: null }, { status: 200 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { configured: true, analysis: null, error: "Formulaire invalide." },
      { status: 400 },
    );
  }

  const file = formData.get("screenshot");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { configured: true, analysis: null, error: "Capture d'écran requise." },
      { status: 400 },
    );
  }

  const validation = validateScreenshot(file.type, file.size);
  if (!validation.ok) {
    return NextResponse.json(
      { configured: true, analysis: null, error: validation.errorFr },
      { status: 400 },
    );
  }

  let expectedDungeon: ExpectedDungeonTarget | null = null;
  const rawDungeonId = String(formData.get("dungeon_id") ?? "").trim();
  const dungeonId = /^\d+$/.test(rawDungeonId) ? Number(rawDungeonId) : null;

  if (supabaseReady && dungeonId && dungeonId >= 1) {
    const adminSupabase = createAdminSupabaseClient();
    const { data: dungeon } = await adminSupabase
      .from("dungeons")
      .select("name_fr, name_en, boss_name_fr, boss_name_en")
      .eq("id", dungeonId)
      .maybeSingle();

    if (dungeon) {
      expectedDungeon = {
        bossNameFr: dungeon.boss_name_fr,
        bossNameEn: dungeon.boss_name_en,
        dungeonNameFr: dungeon.name_fr,
        dungeonNameEn: dungeon.name_en,
      };
    }
  } else {
    const expectedBossFr = String(formData.get("expected_boss_fr") ?? "").trim();
    const expectedBossEn = String(formData.get("expected_boss_en") ?? "").trim();
    if (expectedBossFr || expectedBossEn) {
      expectedDungeon = {
        bossNameFr: expectedBossFr || expectedBossEn,
        bossNameEn: expectedBossEn || null,
      };
    }
  }

  try {
    const imageBytes = new Uint8Array(await file.arrayBuffer());
    const result = await analyzeDofusScreenshot({
      imageBytes,
      mimeType: validation.mimeType,
      expectedDungeon,
    });

    return NextResponse.json(
      {
        configured: true,
        modelUsed: result.modelUsed,
        analysis: result.analysis,
      },
      { status: 200 },
    );
  } catch (err) {
    const status =
      err instanceof GeminiApiError && err.status === 429 ? 429 : 502;
    console.error("Screenshot analysis failed:", err);
    return NextResponse.json(
      {
        configured: true,
        analysis: null,
        error:
          err instanceof GeminiApiError && err.status === 429
            ? err.message
            : "Analyse IA indisponible pour le moment.",
      },
      { status },
    );
  }
}
