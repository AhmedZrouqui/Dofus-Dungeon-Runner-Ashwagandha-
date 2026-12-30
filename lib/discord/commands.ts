import {
  analyzeDofusScreenshot,
  isGeminiConfigured,
} from "@/lib/ai/gemini-screenshot";
import { getDofusClassName } from "@/lib/data/classes";
import { DOFUS_CLASS_SLUGS, type DofusClassSlug, type Dungeon, type Profile, type Run, type WeeklyChallenge } from "@/lib/domain/types";
import type { ScreenshotVerification } from "@/lib/domain/screenshot-analysis";
import { rankChallengeRuns } from "@/lib/domain/ranking";
import { formatDuration, parseDuration } from "@/lib/domain/time-parser";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { syncChallengeAnnouncement } from "./announcement-sync";
import { buildDiscordAvatarUrl } from "./guild";
import { recordRunAndEvaluate, validateScreenshot } from "./run-service";

export interface DiscordUser {
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
}

export interface DiscordAttachment {
  id: string;
  url: string;
  content_type?: string;
  size: number;
  filename: string;
}

export interface DiscordCommandOption {
  name: string;
  type: number;
  value?: string | number | boolean;
}

export interface DiscordInteractionPayload {
  id: string;
  application_id: string;
  type: number;
  token: string;
  member?: {
    nick?: string | null;
    user: DiscordUser;
    roles?: string[];
  };
  user?: DiscordUser;
  data?: {
    name: string;
    options?: DiscordCommandOption[];
    resolved?: {
      attachments?: Record<string, DiscordAttachment>;
    };
  };
}

function getAppUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(
    /\/+$/,
    "",
  );
}

export async function upsertDiscordProfile(
  discordUser: DiscordUser,
  memberNick?: string | null,
): Promise<Profile> {
  const supabase = createAdminSupabaseClient();
  const nickname =
    memberNick?.trim() ||
    discordUser.global_name?.trim() ||
    discordUser.username;
  const avatarUrl = buildDiscordAvatarUrl(discordUser.id, discordUser.avatar);

  const { data: existing } = await supabase
    .from("profiles")
    .select("*")
    .eq("discord_id", discordUser.id)
    .maybeSingle();

  if (existing) {
    const { data: updated, error } = await supabase
      .from("profiles")
      .update({
        discord_username: discordUser.username,
        discord_nickname: nickname,
        discord_avatar_url: avatarUrl,
      })
      .eq("id", (existing as Profile).id)
      .select("*")
      .single();
    if (error || !updated) {
      throw new Error(`Failed updating Discord profile: ${error?.message}`);
    }
    return updated as Profile;
  }

  const { data: created, error } = await supabase
    .from("profiles")
    .insert({
      discord_id: discordUser.id,
      discord_username: discordUser.username,
      discord_nickname: nickname,
      discord_avatar_url: avatarUrl,
      locale: "fr",
    })
    .select("*")
    .single();

  if (error || !created) {
    throw new Error(`Failed creating Discord profile: ${error?.message}`);
  }
  return created as Profile;
}

async function getActiveChallengeAndDungeon(): Promise<{
  challenge: WeeklyChallenge;
  dungeon: Dungeon;
} | null> {
  const supabase = createAdminSupabaseClient();
  const { data: challenge } = await supabase
    .from("weekly_challenges")
    .select("*")
    .eq("status", "active")
    .maybeSingle();

  if (!challenge) return null;

  const { data: dungeon } = await supabase
    .from("dungeons")
    .select("*")
    .eq("id", (challenge as WeeklyChallenge).dungeon_id)
    .maybeSingle();

  if (!dungeon) return null;

  return {
    challenge: challenge as WeeklyChallenge,
    dungeon: dungeon as Dungeon,
  };
}

export async function handleJoinCommand(
  interaction: DiscordInteractionPayload,
) {
  const user = interaction.member?.user ?? interaction.user;
  if (!user) {
    return { type: 4, data: { content: "Utilisateur Discord introuvable.", flags: 64 } };
  }

  const active = await getActiveChallengeAndDungeon();
  if (!active) {
    return {
      type: 4,
      data: {
        content: "😴 Aucun défi actif cette semaine ! Reviens dès que le Maître du Jeu lance le prochain donjon.",
        flags: 64,
      },
    };
  }

  const profile = await upsertDiscordProfile(user, interaction.member?.nick);
  const supabase = createAdminSupabaseClient();

  await supabase.from("challenge_participants").upsert(
    {
      challenge_id: active.challenge.id,
      profile_id: profile.id,
      dofus_name: profile.dofus_name ?? profile.discord_nickname,
      dofus_class: profile.dofus_class,
    },
    { onConflict: "challenge_id,profile_id" },
  );

  const displayName = profile.dofus_name || profile.discord_nickname;
  void syncChallengeAnnouncement(active.challenge.id, {
    name: displayName,
    classNameFr: getDofusClassName(profile.dofus_class, "fr"),
  });
  return {
    type: 4,
    data: {
      embeds: [
        {
          title: `⚔️ ${displayName} rejoint l'arène !`,
          description: `Tu es inscrit au défi **${active.dungeon.name_fr}** (Semaine ${active.challenge.week_number}) !\n\nUtilise \`/submit\` ici ou va sur [${getAppUrl()}](${getAppUrl()}) pour balancer ta run.`,
          color: 0x2ed573,
          thumbnail: active.dungeon.boss_image_url
            ? { url: active.dungeon.boss_image_url }
            : undefined,
        },
      ],
    },
  };
}

export async function handleLeaderboardCommand() {
  const active = await getActiveChallengeAndDungeon();
  if (!active) {
    return {
      type: 4,
      data: {
        content: "😴 Aucun défi actif cette semaine !",
        flags: 64,
      },
    };
  }

  const supabase = createAdminSupabaseClient();
  const [runsRes, profilesRes] = await Promise.all([
    supabase
      .from("runs")
      .select("*")
      .eq("challenge_id", active.challenge.id),
    supabase.from("profiles").select("*"),
  ]);

  const runs = (runsRes.data as Run[] | null) ?? [];
  const profiles = (profilesRes.data as Profile[] | null) ?? [];
  const profilesById = Object.fromEntries(profiles.map((p) => [p.id, p]));
  const ranked = rankChallengeRuns(runs, active.challenge.ranking_mode);

  const medals = ["🥇", "🥈", "🥉"];
  const lines = ranked.slice(0, 10).map((entry) => {
    const p = profilesById[entry.profileId];
    const name = p?.dofus_name || p?.discord_nickname || "Aventurier";
    const prefix = medals[entry.rank - 1] ?? `**#${entry.rank}**`;
    const scorePart =
      entry.bestRun.score !== null ? ` • ${entry.bestRun.score} pts` : "";
    return `${prefix} **${name}** — \`${formatDuration(entry.bestRun.duration_seconds)}\` • ${entry.bestRun.turns}T${scorePart}`;
  });

  return {
    type: 4,
    data: {
      embeds: [
        {
          title: `🏆 Classement — ${active.dungeon.name_fr}`,
          description:
            lines.length > 0
              ? `${lines.join("\n")}\n\n👉 [Voir les captures & réagir](${getAppUrl()})`
              : `Personne n'a encore osé affronter **${active.dungeon.boss_name_fr}**…\n\n👉 [Ouvrir l'arène](${getAppUrl()})`,
          color: 0xf5b942,
          thumbnail: active.dungeon.boss_image_url
            ? { url: active.dungeon.boss_image_url }
            : undefined,
        },
      ],
    },
  };
}

export async function patchInteractionFollowup(
  applicationId: string,
  token: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const res = await fetch(
    `https://discord.com/api/v10/webhooks/${applicationId}/${token}/messages/@original`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) {
    console.warn(`Failed patching Discord followup (${res.status})`);
  }
}

export async function processDeferredSubmitCommand(
  interaction: DiscordInteractionPayload,
): Promise<void> {
  const reply = (payload: Record<string, unknown>) =>
    patchInteractionFollowup(interaction.application_id, interaction.token, payload);

  try {
    const user = interaction.member?.user ?? interaction.user;
    if (!user) {
      await reply({ content: "Utilisateur Discord introuvable." });
      return;
    }

    const active = await getActiveChallengeAndDungeon();
    if (!active) {
      await reply({ content: "😴 Aucun défi actif cette semaine !" });
      return;
    }

    const options = interaction.data?.options ?? [];
    const getOpt = (name: string) => options.find((o) => o.name === name)?.value;

    const attachmentId = getOpt("screenshot");
    const attachment =
      typeof attachmentId === "string"
        ? interaction.data?.resolved?.attachments?.[attachmentId]
        : undefined;

    if (!attachment) {
      await reply({ content: "❌ Capture d'écran manquante." });
      return;
    }

    const rawTimeOpt = getOpt("time");
    const rawTime = typeof rawTimeOpt === "string" ? rawTimeOpt.trim() : "";
    let durationSeconds = rawTime ? parseDuration(rawTime) : null;
    if (rawTime && durationSeconds === null) {
      await reply({
        content: "❌ Format de temps invalide. Exemple valide : `04:12` ou `1:05:30`.",
      });
      return;
    }

    const rawTurnsOpt = getOpt("turns");
    const hasTurnsOpt =
      rawTurnsOpt !== undefined &&
      rawTurnsOpt !== null &&
      String(rawTurnsOpt).trim() !== "";
    let turns = hasTurnsOpt ? Number(rawTurnsOpt) : null;
    if (hasTurnsOpt && (turns === null || !Number.isInteger(turns) || turns < 1)) {
      await reply({ content: "❌ Le nombre de tours doit être un entier ≥ 1." });
      return;
    }

    const rawScore = getOpt("score");
    const score =
      rawScore !== undefined && rawScore !== null ? Number(rawScore) : null;
    if (score !== null && (!Number.isInteger(score) || score < 0)) {
      await reply({ content: "❌ Le score doit être un entier ≥ 0." });
      return;
    }

    const rawNote = getOpt("note");
    const note = typeof rawNote === "string" ? rawNote.slice(0, 200) : null;

    const rawClass = getOpt("class");
    const dofusClass =
      typeof rawClass === "string" &&
      (DOFUS_CLASS_SLUGS as readonly string[]).includes(rawClass)
        ? (rawClass as DofusClassSlug)
        : null;

    const preCheck = validateScreenshot(attachment.content_type, attachment.size);
    if (!preCheck.ok) {
      await reply({ content: `❌ ${preCheck.errorFr}` });
      return;
    }

    const imgRes = await fetch(attachment.url, {
      signal: AbortSignal.timeout(10000),
    });
    if (!imgRes.ok) {
      await reply({ content: "❌ Impossible de télécharger la capture Discord." });
      return;
    }

    const imageBytes = new Uint8Array(await imgRes.arrayBuffer());

    let aiAnalysis: ScreenshotVerification | null = null;
    const needsAiExtraction = durationSeconds === null || turns === null;
    if (needsAiExtraction) {
      if (!isGeminiConfigured()) {
        await reply({
          content:
            "❌ Précise les options `time` et `turns` (la détection IA n'est pas configurée).",
        });
        return;
      }

      try {
        const aiResult = await analyzeDofusScreenshot({
          imageBytes,
          mimeType: preCheck.mimeType,
          expectedDungeon: {
            bossNameFr: active.dungeon.boss_name_fr,
            bossNameEn: active.dungeon.boss_name_en,
            dungeonNameFr: active.dungeon.name_fr,
            dungeonNameEn: active.dungeon.name_en,
          },
        });
        aiAnalysis = aiResult.analysis;
        if (durationSeconds === null && aiAnalysis.durationSeconds !== null) {
          durationSeconds = aiAnalysis.durationSeconds;
        }
        if (turns === null && aiAnalysis.turns !== null) {
          turns = aiAnalysis.turns;
        }
      } catch (err) {
        console.warn("Discord /submit AI extraction failed:", err);
      }
    }

    if (durationSeconds === null || turns === null) {
      await reply({
        content:
          "❌ Impossible de lire le temps ou les tours depuis la capture. Relance `/submit` en précisant `time` (ex: `04:12`) et `turns`.",
      });
      return;
    }

    const profile = await upsertDiscordProfile(user, interaction.member?.nick);

    const result = await recordRunAndEvaluate({
      profile,
      dungeon: active.dungeon,
      challenge: active.challenge,
      durationSeconds,
      turns,
      score,
      dofusClass,
      note,
      source: "discord",
      imageBytes,
      imageMimeType: preCheck.mimeType,
    });

    const displayName = profile.dofus_name || profile.discord_nickname;
    const extras: string[] = [];
    if (aiAnalysis) {
      if (aiAnalysis.status === "verified") {
        extras.push("✅ **Vérifié IA** (Solo • Boss confirmé)");
      } else {
        const flags: string[] = [];
        if (aiAnalysis.warnings.includes("not_fight_screen")) flags.push("écran non reconnu");
        if (aiAnalysis.warnings.includes("not_solo")) flags.push("combat non-solo");
        if (aiAnalysis.warnings.includes("no_winner")) flags.push("aucun gagnant");
        if (aiAnalysis.warnings.includes("wrong_boss")) flags.push("boss non confirmé");
        if (flags.length > 0) {
          extras.push(`⚠️ **Contrôle IA** : ${flags.join(" • ")}`);
        }
      }
    }
    if (result.dethroned) extras.push("👑 **Couronne volée ! Tu passes #1 !**");
    if (result.brokeCrown) extras.push("🏆 **Nouveau record absolu sur ce donjon !**");

    await reply({
      embeds: [
        {
          title: `✅ GG ${displayName} ! Run enregistrée`,
          description: [
            `**${active.dungeon.name_fr}** — \`${formatDuration(result.run.duration_seconds)}\` • **${result.run.turns}T**${result.run.score !== null ? ` • **${result.run.score} pts**` : ""}`,
            result.run.note ? `> ${result.run.note}` : null,
            ...extras,
            `👉 [Voir sur l'arène](${getAppUrl()})`,
          ]
            .filter(Boolean)
            .join("\n"),
          color: result.dethroned ? 0xf5b942 : 0x2ed573,
          thumbnail: active.dungeon.boss_image_url
            ? { url: active.dungeon.boss_image_url }
            : undefined,
        },
      ],
    });
  } catch (err) {
    console.error("Deferred /submit error:", err);
    await reply({
      content: `❌ Erreur : ${err instanceof Error ? err.message : "Impossible d'enregistrer ta run."}`,
    });
  }
}
