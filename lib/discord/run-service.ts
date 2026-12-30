import crypto from "node:crypto";
import { evaluateSubmissionBadges } from "@/lib/domain/badges";
import {
  compareRuns,
  didDethroneLeader,
  findDungeonCrown,
  rankChallengeRuns,
} from "@/lib/domain/ranking";
import { calculateRunScore } from "@/lib/domain/score";
import { formatDuration } from "@/lib/domain/time-parser";
import type {
  BadgeAward,
  DofusClassSlug,
  Dungeon,
  Profile,
  RankingMode,
  Run,
  RunSource,
  WeeklyChallenge,
} from "@/lib/domain/types";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getScreenshotPublicUrl } from "@/lib/supabase/env";
import { sendDethronedWebhook, sendRunSubmittedWebhook } from "./webhooks";

export const MAX_SCREENSHOT_BYTES = 8 * 1024 * 1024;

const MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export function validateScreenshot(
  mimeType: string | null | undefined,
  byteLength: number,
): { ok: true; ext: string; mimeType: string } | { ok: false; errorFr: string; errorEn: string } {
  const normalizedMime = (mimeType ?? "").toLowerCase().split(";")[0].trim();
  const ext = MIME_TO_EXT[normalizedMime];
  if (!ext) {
    return {
      ok: false,
      errorFr: "Format d'image invalide. Utilise PNG, JPG ou WebP.",
      errorEn: "Invalid image format. Use PNG, JPG, or WebP.",
    };
  }
  if (byteLength <= 0 || byteLength > MAX_SCREENSHOT_BYTES) {
    return {
      ok: false,
      errorFr: "L'image doit faire 8 Mo maximum.",
      errorEn: "Image must be 8 MB or smaller.",
    };
  }
  return { ok: true, ext, mimeType: normalizedMime };
}

export interface RecordRunInput {
  profile: Profile;
  dungeon: Dungeon;
  challenge: WeeklyChallenge | null;
  durationSeconds: number;
  turns: number;
  score: number | null;
  dofusClass: DofusClassSlug | null;
  note: string | null;
  source: RunSource;
  imageBytes: Uint8Array;
  imageMimeType: string;
  awaitWebhooks?: boolean;
}

export interface RecordRunOutput {
  run: Run;
  dethroned: boolean;
  brokeCrown: boolean;
  newBadges: BadgeAward[];
}

export async function recordRunAndEvaluate(
  input: RecordRunInput,
): Promise<RecordRunOutput> {
  const validation = validateScreenshot(
    input.imageMimeType,
    input.imageBytes.byteLength,
  );
  if (!validation.ok) {
    throw new Error(validation.errorFr);
  }

  const supabase = createAdminSupabaseClient();
  const storagePath = `${input.profile.id}/${input.dungeon.id}/${crypto.randomUUID()}.${validation.ext}`;

  const { error: uploadError } = await supabase.storage
    .from("run-screenshots")
    .upload(storagePath, input.imageBytes, {
      contentType: validation.mimeType,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Erreur lors de l'upload de la capture : ${uploadError.message}`);
  }

  const rankingMode: RankingMode = input.challenge?.ranking_mode ?? "time";

  const [priorChallengeRes, priorDungeonRes, profileDungeonsRes] =
    await Promise.all([
      input.challenge
        ? supabase
            .from("runs")
            .select("*")
            .eq("challenge_id", input.challenge.id)
        : Promise.resolve({ data: [] as Run[] }),
      supabase.from("runs").select("*").eq("dungeon_id", input.dungeon.id),
      supabase
        .from("runs")
        .select("dungeon_id")
        .eq("profile_id", input.profile.id),
    ]);

  const priorChallengeRuns = (priorChallengeRes.data as Run[] | null) ?? [];
  const priorDungeonRuns = (priorDungeonRes.data as Run[] | null) ?? [];
  const profileUniqueDungeonIds = [
    ...new Set(
      ((profileDungeonsRes.data as Array<{ dungeon_id: number }> | null) ?? []).map(
        (r) => r.dungeon_id,
      ),
    ),
    input.dungeon.id,
  ];

  const scoreBreakdown = calculateRunScore(input.durationSeconds, input.turns);
  const computedScore =
    input.score !== null && input.score !== undefined
      ? input.score
      : scoreBreakdown.total;

  const { data: insertedRun, error: insertError } = await supabase
    .from("runs")
    .insert({
      profile_id: input.profile.id,
      dungeon_id: input.dungeon.id,
      challenge_id: input.challenge?.id ?? null,
      duration_seconds: input.durationSeconds,
      turns: input.turns,
      score: computedScore,
      dofus_class: input.dofusClass ?? input.profile.dofus_class,
      screenshot_path: storagePath,
      note: input.note?.trim() ? input.note.trim().slice(0, 200) : null,
      source: input.source,
    })
    .select("*")
    .single();

  if (insertError || !insertedRun) {
    // Cleanup uploaded screenshot so no orphan file remains
    await supabase.storage.from("run-screenshots").remove([storagePath]);
    throw new Error(
      `Impossible d'enregistrer la run : ${insertError?.message ?? "unknown"}`,
    );
  }

  const run = insertedRun as Run;

  if (input.challenge) {
    await supabase.from("challenge_participants").upsert(
      {
        challenge_id: input.challenge.id,
        profile_id: input.profile.id,
      },
      { onConflict: "challenge_id,profile_id" },
    );
  }

  const priorCrown = findDungeonCrown(priorDungeonRuns);
  const brokeCrown =
    priorCrown === null || compareRuns(run, priorCrown, "time") < 0;

  let dethroned = false;
  if (input.challenge && priorChallengeRuns.length > 0) {
    const rankedBefore = rankChallengeRuns(priorChallengeRuns, rankingMode);
    const previousLeaderRun = rankedBefore[0]?.bestRun ?? null;
    if (didDethroneLeader(previousLeaderRun, run, rankingMode) && previousLeaderRun) {
      dethroned = true;
      const { data: prevProfile } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", previousLeaderRun.profile_id)
        .maybeSingle();

      if (prevProfile) {
        const deltaSeconds =
          previousLeaderRun.duration_seconds - run.duration_seconds;
        const deltaLabel =
          rankingMode === "time" && deltaSeconds > 0
            ? `⚡ **-${formatDuration(deltaSeconds)}** par rapport à l'ancien record !`
            : rankingMode === "turns"
              ? `🔄 Ancien record : ${previousLeaderRun.turns}T → Nouveau : **${run.turns}T**`
              : `🎯 Ancien record : ${previousLeaderRun.score ?? 0} pts → Nouveau : **${run.score ?? 0} pts**`;

        const dethronePromise = sendDethronedWebhook({
          challenge: input.challenge,
          dungeon: input.dungeon,
          newLeader: input.profile,
          previousLeader: prevProfile as Profile,
          durationSeconds: run.duration_seconds,
          turns: run.turns,
          score: run.score,
          deltaLabel,
        }).catch((err) => {
          console.warn("Dethroned webhook failed:", err);
        });
        if (input.awaitWebhooks) {
          await dethronePromise;
        } else {
          void dethronePromise;
        }
      }
    }
  }

  const newBadges = evaluateSubmissionBadges({
    run,
    challengeId: input.challenge?.id ?? null,
    rankingMode,
    priorChallengeRuns,
    profileUniqueDungeonIds,
  });

  if (newBadges.length > 0) {
    for (const badge of newBadges) {
      await supabase.from("user_badges").insert(badge).then(
        () => undefined,
        () => undefined,
      );
    }
  }

  let currentRank: number | null = null;
  let totalPlayers: number | null = null;
  if (input.challenge) {
    const rankedAfter = rankChallengeRuns(
      [...priorChallengeRuns, run],
      rankingMode,
    );
    const mine = rankedAfter.find((e) => e.profileId === input.profile.id);
    currentRank = mine?.rank ?? null;
    totalPlayers = rankedAfter.length;
  }

  const runWebhookPromise = sendRunSubmittedWebhook({
    run,
    profile: input.profile,
    dungeon: input.dungeon,
    challenge: input.challenge,
    scoreBreakdown: {
      ...scoreBreakdown,
      total: computedScore,
    },
    currentRank,
    totalPlayers,
    dethroned,
    brokeCrown,
    newBadges,
    screenshotUrl: getScreenshotPublicUrl(run.screenshot_path),
  }).catch((err) => {
    console.warn("Run submitted webhook failed:", err);
  });
  if (input.awaitWebhooks) {
    await runWebhookPromise;
  } else {
    void runWebhookPromise;
  }

  return {
    run,
    dethroned,
    brokeCrown,
    newBadges,
  };
}
