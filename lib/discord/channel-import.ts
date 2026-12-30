import { analyzeDofusStreak } from "@/lib/ai/gemini-screenshot";
import {
  groupMessagesIntoStreaks,
  type DiscordChannelMessage,
  type MessageStreak,
} from "@/lib/domain/discord-streaks";
import type { StreakIgnoreReason } from "@/lib/domain/screenshot-analysis";
import { calculateRunScore } from "@/lib/domain/score";
import { formatDuration } from "@/lib/domain/time-parser";
import type {
  DofusClassSlug,
  Dungeon,
  Profile,
  Run,
  WeeklyChallenge,
} from "@/lib/domain/types";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { upsertDiscordProfile } from "./commands";
import { fetchGuildMember } from "./guild";
import { recordRunAndEvaluate, validateScreenshot } from "./run-service";

export type ImportWindow = "challenge" | "7d" | "14d";

export interface ImportAuthorInfo {
  id: string;
  username: string;
  global_name: string | null;
  nickname: string;
  avatar: string | null;
}

export interface ImportCandidate {
  key: string;
  streakId: string;
  messageTimestamp: string;
  discordUser: ImportAuthorInfo;
  dofusName: string;
  dofusClass: DofusClassSlug | null;
  detectedClass: DofusClassSlug | null;
  duration: string;
  durationSeconds: number;
  turns: number;
  estimatedScore: number;
  matchedBossName: string;
  winnerLevel: number | null;
  proofImageUrl: string;
  proofMimeType: string;
  imageCount: number;
  isDuplicate: boolean;
  existingRunId?: string;
}

export interface IgnoredStreakItem {
  key: string;
  streakId: string;
  messageTimestamp: string;
  discordUser: ImportAuthorInfo;
  reason: StreakIgnoreReason | "download_failed" | "ai_failed";
  detail?: string;
  winners: string[];
  losers: string[];
  duration: string | null;
  turns: number | null;
  thumbnailUrl: string | null;
  imageCount: number;
}

export interface ImportScanResult {
  challengeId: string;
  challengeTitleFr: string;
  challengeTitleEn: string;
  dungeonId: number;
  dungeonNameFr: string;
  dungeonNameEn: string;
  bossNameFr: string;
  bossNameEn: string;
  window: ImportWindow;
  sinceIso: string;
  totalMessagesFetched: number;
  totalStreaksFound: number;
  ready: ImportCandidate[];
  duplicates: ImportCandidate[];
  ignored: IgnoredStreakItem[];
}

export interface CommitImportItem {
  key: string;
  messageTimestamp: string;
  discordUser: ImportAuthorInfo;
  dofusName: string;
  dofusClass: DofusClassSlug | null;
  durationSeconds: number;
  turns: number;
  proofImageUrl: string;
  proofMimeType: string;
}

export interface CommitImportResult {
  imported: Array<{
    key: string;
    name: string;
    duration: string;
    turns: number;
    score: number;
    runId: string;
  }>;
  skippedDuplicates: Array<{
    key: string;
    name: string;
    reason: string;
  }>;
  failed: Array<{
    key: string;
    name: string;
    error: string;
  }>;
}

export function isAllowedDiscordCdnUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    return (
      parsed.hostname === "cdn.discordapp.com" ||
      parsed.hostname === "media.discordapp.net"
    );
  } catch {
    return false;
  }
}

export async function fetchChannelMessages(params: {
  channelId: string;
  sinceMs?: number | null;
  maxPages?: number;
}): Promise<DiscordChannelMessage[]> {
  const botToken = process.env.DISCORD_BOT_TOKEN?.trim();
  if (!botToken) {
    throw new Error("DISCORD_BOT_TOKEN manquant dans les variables d'environnement.");
  }

  const maxPages = params.maxPages ?? 5;
  const collected: DiscordChannelMessage[] = [];
  let beforeId: string | null = null;

  for (let page = 0; page < maxPages; page++) {
    const query = new URLSearchParams({ limit: "100" });
    if (beforeId) query.set("before", beforeId);

    const res = await fetch(
      `https://discord.com/api/v10/channels/${params.channelId}/messages?${query.toString()}`,
      {
        headers: {
          Authorization: `Bot ${botToken}`,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      },
    );

    if (res.status === 401) {
      throw new Error("Token du bot Discord invalide (401).");
    }
    if (res.status === 403) {
      throw new Error(
        "Accès refusé (403) : donne au bot les permissions « Voir le salon » et « Lire l'historique des messages ».",
      );
    }
    if (res.status === 404) {
      throw new Error("Salon Discord introuvable (404). Vérifie l'ID du salon.");
    }
    if (!res.ok) {
      throw new Error(`Erreur API Discord (${res.status}).`);
    }

    const batch = (await res.json()) as DiscordChannelMessage[];
    if (!Array.isArray(batch) || batch.length === 0) {
      break;
    }

    collected.push(...batch);

    const oldest = batch[batch.length - 1];
    const oldestTs = Date.parse(oldest.timestamp);
    if (
      batch.length < 100 ||
      (params.sinceMs !== null &&
        params.sinceMs !== undefined &&
        Number.isFinite(oldestTs) &&
        oldestTs < params.sinceMs)
    ) {
      break;
    }

    beforeId = oldest.id;
  }

  return collected;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const current = nextIndex++;
      results[current] = await worker(items[current], current);
    }
  }

  const workerCount = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

export async function scanDiscordChannelForChallenge(params: {
  channelId: string;
  window: ImportWindow;
}): Promise<ImportScanResult> {
  const supabase = createAdminSupabaseClient();

  const { data: activeChallengeRow } = await supabase
    .from("weekly_challenges")
    .select("*")
    .eq("status", "active")
    .maybeSingle();

  if (!activeChallengeRow) {
    throw new Error("Aucun défi hebdo actif à importer.");
  }
  const challenge = activeChallengeRow as WeeklyChallenge;

  const { data: dungeonRow } = await supabase
    .from("dungeons")
    .select("*")
    .eq("id", challenge.dungeon_id)
    .maybeSingle();

  if (!dungeonRow) {
    throw new Error("Donjon du défi actif introuvable.");
  }
  const dungeon = dungeonRow as Dungeon;

  const sinceMs =
    params.window === "7d"
      ? Date.now() - 7 * 86400_000
      : params.window === "14d"
        ? Date.now() - 14 * 86400_000
        : Date.parse(challenge.starts_at);

  const messages = await fetchChannelMessages({
    channelId: params.channelId,
    sinceMs,
    maxPages: 5,
  });

  const streaks = groupMessagesIntoStreaks(messages, { sinceMs });

  const [profilesRes, runsRes, participantsRes] = await Promise.all([
    supabase.from("profiles").select("*"),
    supabase.from("runs").select("*").eq("challenge_id", challenge.id),
    supabase
      .from("challenge_participants")
      .select("profile_id, dofus_name, dofus_class")
      .eq("challenge_id", challenge.id),
  ]);

  const profiles = (profilesRes.data as Profile[] | null) ?? [];
  const profileByDiscordId = new Map<string, Profile>(
    profiles.map((p) => [p.discord_id, p]),
  );
  const participantByProfileId = new Map<
    string,
    { dofus_name: string | null; dofus_class: DofusClassSlug | null }
  >(
    (
      (participantsRes.data as Array<{
        profile_id: string;
        dofus_name: string | null;
        dofus_class: DofusClassSlug | null;
      }> | null) ?? []
    ).map((entry) => [
      entry.profile_id,
      { dofus_name: entry.dofus_name, dofus_class: entry.dofus_class },
    ]),
  );

  const existingRuns = (runsRes.data as Run[] | null) ?? [];
  const existingRunByDiscordId = new Map<string, Run>();
  const profileById = new Map<string, Profile>(profiles.map((p) => [p.id, p]));
  for (const run of existingRuns) {
    const prof = profileById.get(run.profile_id);
    if (!prof) continue;
    const prev = existingRunByDiscordId.get(prof.discord_id);
    if (!prev) {
      existingRunByDiscordId.set(prof.discord_id, run);
      continue;
    }
    const prevScore =
      prev.score ?? calculateRunScore(prev.duration_seconds, prev.turns).total;
    const currScore =
      run.score ?? calculateRunScore(run.duration_seconds, run.turns).total;
    if (
      currScore > prevScore ||
      (currScore === prevScore && run.duration_seconds < prev.duration_seconds) ||
      (currScore === prevScore &&
        run.duration_seconds === prev.duration_seconds &&
        run.turns < prev.turns)
    ) {
      existingRunByDiscordId.set(prof.discord_id, run);
    }
  }

  // Resolve guild nicknames once per unique Discord author
  const uniqueAuthors = Array.from(
    new Map(streaks.map((s) => [s.author.id, s.author])).values(),
  );
  const authorInfoMap = new Map<string, ImportAuthorInfo>();
  await mapWithConcurrency(uniqueAuthors, 4, async (author) => {
    const member = await fetchGuildMember(author.id);
    const nickname =
      member.status === "member"
        ? member.nickname
        : author.global_name?.trim() || author.username;
    const avatar =
      member.status === "member"
        ? member.avatarUrl
        : author.avatar
          ? `https://cdn.discordapp.com/avatars/${author.id}/${author.avatar}.png?size=128`
          : null;
    authorInfoMap.set(author.id, {
      id: author.id,
      username: author.username,
      global_name: author.global_name,
      nickname,
      avatar,
    });
  });

  const ready: ImportCandidate[] = [];
  const duplicates: ImportCandidate[] = [];
  const ignored: IgnoredStreakItem[] = [];

  await mapWithConcurrency(streaks, 3, async (streak: MessageStreak) => {
    const authorInfo = authorInfoMap.get(streak.author.id) ?? {
      id: streak.author.id,
      username: streak.author.username,
      global_name: streak.author.global_name,
      nickname: streak.author.global_name?.trim() || streak.author.username,
      avatar: null,
    };

    const existingProfile = profileByDiscordId.get(authorInfo.id);
    const existingParticipant = existingProfile
      ? participantByProfileId.get(existingProfile.id)
      : undefined;

    // Skip all screenshots immediately if this player already submitted any run on this challenge
    const alreadySubmittedRun = existingRunByDiscordId.get(authorInfo.id);
    if (alreadySubmittedRun) {
      const existingScore =
        alreadySubmittedRun.score ??
        calculateRunScore(
          alreadySubmittedRun.duration_seconds,
          alreadySubmittedRun.turns,
        ).total;
      duplicates.push({
        key: `${streak.id}:existing`,
        streakId: streak.id,
        messageTimestamp: streak.firstTimestamp,
        discordUser: authorInfo,
        dofusName:
          existingParticipant?.dofus_name ||
          existingProfile?.dofus_name ||
          authorInfo.nickname,
        dofusClass:
          existingParticipant?.dofus_class ??
          existingProfile?.dofus_class ??
          null,
        detectedClass: null,
        duration: formatDuration(alreadySubmittedRun.duration_seconds),
        durationSeconds: alreadySubmittedRun.duration_seconds,
        turns: alreadySubmittedRun.turns,
        estimatedScore: existingScore,
        matchedBossName: dungeon.boss_name_fr,
        winnerLevel: null,
        proofImageUrl: streak.attachments[0]?.url ?? "",
        proofMimeType: streak.attachments[0]?.mimeType ?? "image/png",
        imageCount: streak.attachments.length,
        isDuplicate: true,
        existingRunId: alreadySubmittedRun.id,
      });
      return;
    }

    const cappedAttachments = streak.attachments.slice(0, 6);
    const downloaded: Array<{
      att: (typeof cappedAttachments)[number];
      bytes: Uint8Array;
    }> = [];

    for (const att of cappedAttachments) {
      if (!isAllowedDiscordCdnUrl(att.url)) continue;
      try {
        const res = await fetch(att.url, {
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) continue;
        const bytes = new Uint8Array(await res.arrayBuffer());
        downloaded.push({ att, bytes });
      } catch {
        // skip individual broken attachment
      }
    }

    if (downloaded.length === 0) {
      ignored.push({
        key: `${streak.id}:dl`,
        streakId: streak.id,
        messageTimestamp: streak.firstTimestamp,
        discordUser: authorInfo,
        reason: "download_failed",
        detail: "Impossible de télécharger les images.",
        winners: [],
        losers: [],
        duration: null,
        turns: null,
        thumbnailUrl: cappedAttachments[0]?.url ?? null,
        imageCount: streak.attachments.length,
      });
      return;
    }

    let fights;
    try {
      const result = await analyzeDofusStreak({
        images: downloaded.map((d) => ({
          bytes: d.bytes,
          mimeType: d.att.mimeType,
        })),
        expectedDungeon: {
          bossNameFr: dungeon.boss_name_fr,
          bossNameEn: dungeon.boss_name_en,
          dungeonNameFr: dungeon.name_fr,
          dungeonNameEn: dungeon.name_en,
        },
      });
      fights = result.fights;
    } catch (err) {
      ignored.push({
        key: `${streak.id}:ai`,
        streakId: streak.id,
        messageTimestamp: streak.firstTimestamp,
        discordUser: authorInfo,
        reason: "ai_failed",
        detail: err instanceof Error ? err.message : "Erreur Gemini",
        winners: [],
        losers: [],
        duration: null,
        turns: null,
        thumbnailUrl: downloaded[0]?.att.url ?? null,
        imageCount: streak.attachments.length,
      });
      return;
    }

    if (fights.length === 0) {
      ignored.push({
        key: `${streak.id}:empty`,
        streakId: streak.id,
        messageTimestamp: streak.firstTimestamp,
        discordUser: authorInfo,
        reason: "not_fight_screen",
        winners: [],
        losers: [],
        duration: null,
        turns: null,
        thumbnailUrl: downloaded[0]?.att.url ?? null,
        imageCount: streak.attachments.length,
      });
      return;
    }

    fights.forEach((fight, idx) => {
      const thumbIndex = fight.summaryImageIndex ?? fight.characterImageIndex ?? 0;
      const chosenAtt = downloaded[thumbIndex]?.att ?? downloaded[0].att;

      if (
        fight.importStatus !== "ready" ||
        !fight.duration ||
        fight.durationSeconds === null ||
        fight.turns === null
      ) {
        ignored.push({
          key: `${streak.id}:f${idx}`,
          streakId: streak.id,
          messageTimestamp: streak.firstTimestamp,
          discordUser: authorInfo,
          reason: fight.ignoreReason ?? "not_fight_screen",
          winners: fight.winners,
          losers: fight.losers,
          duration: fight.duration,
          turns: fight.turns,
          thumbnailUrl: chosenAtt.url,
          imageCount: streak.attachments.length,
        });
        return;
      }

      const score = calculateRunScore(fight.durationSeconds, fight.turns).total;
      const dofusName =
        fight.winners[0] ||
        existingParticipant?.dofus_name ||
        existingProfile?.dofus_name ||
        authorInfo.nickname;
      const resolvedClass =
        fight.detectedClass ??
        existingParticipant?.dofus_class ??
        existingProfile?.dofus_class ??
        null;

      const candidate: ImportCandidate = {
        key: `${streak.id}:f${idx}`,
        streakId: streak.id,
        messageTimestamp: streak.firstTimestamp,
        discordUser: authorInfo,
        dofusName,
        dofusClass: resolvedClass,
        detectedClass: fight.detectedClass,
        duration: fight.duration,
        durationSeconds: fight.durationSeconds,
        turns: fight.turns,
        estimatedScore: score,
        matchedBossName: fight.matchedBossName ?? dungeon.boss_name_fr,
        winnerLevel: fight.winnerLevel,
        proofImageUrl: chosenAtt.url,
        proofMimeType: chosenAtt.mimeType,
        imageCount: streak.attachments.length,
        isDuplicate: false,
      };

      ready.push(candidate);
    });
  });

  // Deduplicate multiple ready attempts from the same Discord user: keep their best run
  const bestReadyByDiscordId = new Map<string, ImportCandidate>();
  for (const cand of ready) {
    const prev = bestReadyByDiscordId.get(cand.discordUser.id);
    if (!prev) {
      bestReadyByDiscordId.set(cand.discordUser.id, cand);
      continue;
    }
    const isBetter =
      cand.estimatedScore > prev.estimatedScore ||
      (cand.estimatedScore === prev.estimatedScore &&
        cand.durationSeconds < prev.durationSeconds) ||
      (cand.estimatedScore === prev.estimatedScore &&
        cand.durationSeconds === prev.durationSeconds &&
        cand.turns < prev.turns);
    if (isBetter) {
      duplicates.push({ ...prev, isDuplicate: true });
      bestReadyByDiscordId.set(cand.discordUser.id, cand);
    } else {
      duplicates.push({ ...cand, isDuplicate: true });
    }
  }
  const uniqueReady = Array.from(bestReadyByDiscordId.values());

  uniqueReady.sort((a, b) => Date.parse(a.messageTimestamp) - Date.parse(b.messageTimestamp));
  duplicates.sort((a, b) => Date.parse(a.messageTimestamp) - Date.parse(b.messageTimestamp));
  ignored.sort((a, b) => Date.parse(a.messageTimestamp) - Date.parse(b.messageTimestamp));

  return {
    challengeId: challenge.id,
    challengeTitleFr: challenge.title_fr,
    challengeTitleEn: challenge.title_en,
    dungeonId: dungeon.id,
    dungeonNameFr: dungeon.name_fr,
    dungeonNameEn: dungeon.name_en,
    bossNameFr: dungeon.boss_name_fr,
    bossNameEn: dungeon.boss_name_en,
    window: params.window,
    sinceIso: new Date(sinceMs).toISOString(),
    totalMessagesFetched: messages.length,
    totalStreaksFound: streaks.length,
    ready: uniqueReady,
    duplicates,
    ignored,
  };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function commitImportedRuns(params: {
  challenge: WeeklyChallenge;
  dungeon: Dungeon;
  items: CommitImportItem[];
}): Promise<CommitImportResult> {
  const supabase = createAdminSupabaseClient();
  const sortedItems = [...params.items].sort(
    (a, b) => Date.parse(a.messageTimestamp) - Date.parse(b.messageTimestamp),
  );

  const imported: CommitImportResult["imported"] = [];
  const skippedDuplicates: CommitImportResult["skippedDuplicates"] = [];
  const failed: CommitImportResult["failed"] = [];

  for (let i = 0; i < sortedItems.length; i++) {
    const item = sortedItems[i];
    const displayName = item.dofusName.trim() || item.discordUser.nickname;

    try {
      if (
        !Number.isFinite(item.durationSeconds) ||
        item.durationSeconds <= 0 ||
        !Number.isInteger(item.turns) ||
        item.turns < 1
      ) {
        throw new Error("Temps ou nombre de tours invalide.");
      }

      if (!isAllowedDiscordCdnUrl(item.proofImageUrl)) {
        throw new Error("URL de capture Discord invalide.");
      }

      const profile = await upsertDiscordProfile(
        {
          id: item.discordUser.id,
          username: item.discordUser.username,
          global_name: item.discordUser.global_name,
          avatar: item.discordUser.avatar,
        },
        item.discordUser.nickname,
      );

      // Fill missing profile Dofus name / class for brand-new auto-registered users
      const profileUpdates: Partial<Pick<Profile, "dofus_name" | "dofus_class">> = {};
      if (!profile.dofus_name && item.dofusName.trim()) {
        profileUpdates.dofus_name = item.dofusName.trim().slice(0, 64);
      }
      if (!profile.dofus_class && item.dofusClass) {
        profileUpdates.dofus_class = item.dofusClass;
      }
      if (Object.keys(profileUpdates).length > 0) {
        await supabase.from("profiles").update(profileUpdates).eq("id", profile.id);
        Object.assign(profile, profileUpdates);
      }

      const { data: existingRun } = await supabase
        .from("runs")
        .select("id")
        .eq("profile_id", profile.id)
        .eq("challenge_id", params.challenge.id)
        .limit(1)
        .maybeSingle();

      if (existingRun) {
        skippedDuplicates.push({
          key: item.key,
          name: displayName,
          reason: "Déjà soumis sur ce défi.",
        });
        continue;
      }

      const { data: existingParticipant } = await supabase
        .from("challenge_participants")
        .select("dofus_name, dofus_class")
        .eq("challenge_id", params.challenge.id)
        .eq("profile_id", profile.id)
        .maybeSingle();

      const fallbackName =
        item.dofusName.trim() || profile.dofus_name || profile.discord_nickname;
      const fallbackClass = item.dofusClass ?? profile.dofus_class;

      // Ensure player is registered in season_registrations without overwriting an existing locked character
      await supabase
        .from("seasons")
        .upsert(
          {
            season: params.challenge.season,
            title_fr: `Saison ${params.challenge.season}`,
            title_en: `Season ${params.challenge.season}`,
            status: "active",
          },
          { onConflict: "season", ignoreDuplicates: true },
        )
        .then(() => undefined, () => undefined);

      const { data: existingSeasonReg } = await supabase
        .from("season_registrations")
        .select("dofus_name, dofus_class")
        .eq("season", params.challenge.season)
        .eq("profile_id", profile.id)
        .maybeSingle();

      const effectiveSeasonName = existingSeasonReg?.dofus_name || fallbackName;
      const effectiveSeasonClass =
        (existingSeasonReg?.dofus_class as DofusClassSlug | null) ?? fallbackClass;

      if (!existingSeasonReg) {
        await supabase
          .from("season_registrations")
          .insert({
            season: params.challenge.season,
            profile_id: profile.id,
            dofus_name: effectiveSeasonName,
            dofus_class: effectiveSeasonClass,
          })
          .then(() => undefined, () => undefined);
      }

      if (!existingParticipant) {
        await supabase.from("challenge_participants").insert({
          challenge_id: params.challenge.id,
          profile_id: profile.id,
          dofus_name: effectiveSeasonName,
          dofus_class: effectiveSeasonClass,
        });
      } else {
        const participantUpdates: {
          dofus_name?: string;
          dofus_class?: DofusClassSlug | null;
        } = {};
        if (!existingParticipant.dofus_name && effectiveSeasonName) {
          participantUpdates.dofus_name = effectiveSeasonName;
        }
        if (!existingParticipant.dofus_class && effectiveSeasonClass) {
          participantUpdates.dofus_class = effectiveSeasonClass;
        }
        if (Object.keys(participantUpdates).length > 0) {
          await supabase
            .from("challenge_participants")
            .update(participantUpdates)
            .eq("challenge_id", params.challenge.id)
            .eq("profile_id", profile.id);
        }
      }

      const imgRes = await fetch(item.proofImageUrl, {
        signal: AbortSignal.timeout(10000),
      });
      if (!imgRes.ok) {
        throw new Error(`Impossible de télécharger la capture (${imgRes.status}).`);
      }

      const contentType =
        imgRes.headers.get("content-type") || item.proofMimeType || "image/png";
      const imageBytes = new Uint8Array(await imgRes.arrayBuffer());
      const check = validateScreenshot(contentType, imageBytes.byteLength);
      if (!check.ok) {
        throw new Error(check.errorFr);
      }

      const result = await recordRunAndEvaluate({
        profile,
        dungeon: params.dungeon,
        challenge: params.challenge,
        durationSeconds: item.durationSeconds,
        turns: item.turns,
        score: null,
        dofusClass: effectiveSeasonClass,
        note: null,
        source: "discord",
        imageBytes,
        imageMimeType: check.mimeType,
        awaitWebhooks: true,
      });

      imported.push({
        key: item.key,
        name: displayName,
        duration: formatDuration(result.run.duration_seconds),
        turns: result.run.turns,
        score: result.run.score ?? 0,
        runId: result.run.id,
      });

      if (i < sortedItems.length - 1) {
        await sleep(350);
      }
    } catch (err) {
      failed.push({
        key: item.key,
        name: displayName,
        error: err instanceof Error ? err.message : "Erreur inconnue",
      });
    }
  }

  return { imported, skippedDuplicates, failed };
}
