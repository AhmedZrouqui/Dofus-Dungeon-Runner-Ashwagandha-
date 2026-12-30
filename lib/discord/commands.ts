import {
  analyzeThreeTabSubmission,
  isGeminiConfigured,
} from "@/lib/ai/gemini-screenshot";
import { getDofusClassName } from "@/lib/data/classes";
import { validateThreeTabSubmission } from "@/lib/domain/discord-submit-validation";
import { getSeasonCatchupStatus } from "@/lib/domain/seasons";
import { type DofusClassSlug, type Dungeon, type Profile, type Run, type SeasonRegistration, type WeeklyChallenge } from "@/lib/domain/types";
import { rankChallengeRuns } from "@/lib/domain/ranking";
import { formatDuration } from "@/lib/domain/time-parser";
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

  // Ensure season row & season registration exist without overwriting an existing locked character
  await supabase
    .from("seasons")
    .upsert(
      {
        season: active.challenge.season,
        title_fr: `Saison ${active.challenge.season}`,
        title_en: `Season ${active.challenge.season}`,
        status: "active",
      },
      { onConflict: "season", ignoreDuplicates: true },
    )
    .then(() => undefined, () => undefined);

  const { data: existingSeasonReg } = await supabase
    .from("season_registrations")
    .select("dofus_name, dofus_class")
    .eq("season", active.challenge.season)
    .eq("profile_id", profile.id)
    .maybeSingle();

  const lockedName =
    existingSeasonReg?.dofus_name || profile.dofus_name || profile.discord_nickname;
  const lockedClass =
    (existingSeasonReg?.dofus_class as DofusClassSlug | null) ?? profile.dofus_class;

  if (!existingSeasonReg) {
    await supabase
      .from("season_registrations")
      .insert({
        season: active.challenge.season,
        profile_id: profile.id,
        dofus_name: lockedName,
        dofus_class: lockedClass,
      })
      .then(() => undefined, () => undefined);
  }

  await supabase.from("challenge_participants").upsert(
    {
      challenge_id: active.challenge.id,
      profile_id: profile.id,
      dofus_name: lockedName,
      dofus_class: lockedClass,
    },
    { onConflict: "challenge_id,profile_id" },
  );

  const displayName = lockedName;
  void syncChallengeAnnouncement(active.challenge.id, {
    name: displayName,
    classNameFr: getDofusClassName(lockedClass, "fr"),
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
    const attachmentsMap = interaction.data?.resolved?.attachments ?? {};

    const getAttachment = (name: string) => {
      const id = getOpt(name);
      return typeof id === "string" ? attachmentsMap[id] : undefined;
    };

    const attPersonnage = getAttachment("personnage");
    const attResume = getAttachment("resume");
    const attStatistiques = getAttachment("statistiques");

    if (!attPersonnage || !attResume || !attStatistiques) {
      await reply({
        embeds: [
          {
            title: "📸 Les 3 captures sont obligatoires !",
            description: [
              "Pour soumettre ta run sur Discord, envoie bien les **3 onglets** de l'écran `Combat terminé` :",
              "• `personnage` — onglet **Personnage** *(bannière Victoire, perso & classe)*",
              "• `resume` — onglet **Résumé** *(Gagnants + Perdants / Boss)*",
              "• `statistiques` — onglet **Statistiques** *(dégâts, soins, etc.)*",
            ].join("\n"),
            color: 0xf5b942,
          },
        ],
      });
      return;
    }

    const rawNote = getOpt("note");
    const note = typeof rawNote === "string" ? rawNote.slice(0, 200) : null;

    const profile = await upsertDiscordProfile(user, interaction.member?.nick);
    const supabase = createAdminSupabaseClient();

    // Check season subscription (1 locked character per season)
    const { data: seasonRegRow } = await supabase
      .from("season_registrations")
      .select("*")
      .eq("season", active.challenge.season)
      .eq("profile_id", profile.id)
      .maybeSingle();

    if (!seasonRegRow) {
      const [seasonChRes, userRunsRes] = await Promise.all([
        supabase
          .from("weekly_challenges")
          .select("*")
          .eq("season", active.challenge.season),
        supabase
          .from("runs")
          .select("id, profile_id, dungeon_id, challenge_id, duration_seconds, turns, score, created_at")
          .eq("profile_id", profile.id),
      ]);
      const catchup = getSeasonCatchupStatus({
        seasonChallenges: (seasonChRes.data as WeeklyChallenge[] | null) ?? [],
        userRuns: (userRunsRes.data as Run[] | null) ?? [],
      });

      await reply({
        embeds: [
          {
            title: `🔒 Inscription à la Saison ${active.challenge.season} requise !`,
            description: !catchup.canSubscribe
              ? [
                  `Tu dois d'abord valider les donjons des semaines précédentes sur le site avant de t'inscrire à la **Saison ${active.challenge.season}** :`,
                  ...catchup.missingWeeks.map(
                    (w) => `• Semaine ${w.week_number} — **${w.title_fr}**`,
                  ),
                  "",
                  `👉 [Ouvrir l'Arène pour te rattraper](${getAppUrl()})`,
                ].join("\n")
              : `Tu n'es pas encore inscrit à la **Saison ${active.challenge.season}** !\nInscris-toi d'abord pour verrouiller ton personnage & ta classe :\n\n👉 [S'inscrire à la Saison ${active.challenge.season}](${getAppUrl()}/?week=${active.challenge.id}&join=1)`,
            color: 0xf5b942,
          },
        ],
      });
      return;
    }

    const registration = seasonRegRow as SeasonRegistration;

    if (!isGeminiConfigured()) {
      await reply({
        embeds: [
          {
            title: "⚙️ Vérification IA non configurée",
            description:
              "La clé `GEMINI_API_KEY` n'est pas encore configurée sur le serveur. Utilise le site web en attendant !",
            color: 0xff5c5c,
          },
        ],
      });
      return;
    }

    // Validate MIME & size for all 3 screenshots
    const checkPerso = validateScreenshot(attPersonnage.content_type, attPersonnage.size);
    const checkResume = validateScreenshot(attResume.content_type, attResume.size);
    const checkStats = validateScreenshot(attStatistiques.content_type, attStatistiques.size);
    const firstErr = !checkPerso.ok
      ? `Onglet **Personnage** : ${checkPerso.errorFr}`
      : !checkResume.ok
        ? `Onglet **Résumé** : ${checkResume.errorFr}`
        : !checkStats.ok
          ? `Onglet **Statistiques** : ${checkStats.errorFr}`
          : null;

    if (firstErr || !checkPerso.ok || !checkResume.ok || !checkStats.ok) {
      await reply({
        embeds: [
          {
            title: "❌ Format de capture invalide",
            description: firstErr ?? "Utilise des images PNG, JPG ou WebP (8 Mo max).",
            color: 0xff5c5c,
          },
        ],
      });
      return;
    }

    // Download all 3 screenshots in parallel
    const [resPerso, resResume, resStats] = await Promise.all([
      fetch(attPersonnage.url, { signal: AbortSignal.timeout(12000) }),
      fetch(attResume.url, { signal: AbortSignal.timeout(12000) }),
      fetch(attStatistiques.url, { signal: AbortSignal.timeout(12000) }),
    ]);

    if (!resPerso.ok || !resResume.ok || !resStats.ok) {
      await reply({
        embeds: [
          {
            title: "❌ Téléchargement impossible",
            description:
              "Impossible de récupérer tes 3 captures depuis Discord. Réessaie dans un instant !",
            color: 0xff5c5c,
          },
        ],
      });
      return;
    }

    const [bytesPerso, bytesResume, bytesStats] = await Promise.all([
      resPerso.arrayBuffer().then((b) => new Uint8Array(b)),
      resResume.arrayBuffer().then((b) => new Uint8Array(b)),
      resStats.arrayBuffer().then((b) => new Uint8Array(b)),
    ]);

    // Analyze all 3 tabs in one Gemini Vision call
    const aiResult = await analyzeThreeTabSubmission({
      personnage: { bytes: bytesPerso, mimeType: checkPerso.mimeType },
      resume: { bytes: bytesResume, mimeType: checkResume.mimeType },
      statistiques: { bytes: bytesStats, mimeType: checkStats.mimeType },
    });

    const validation = validateThreeTabSubmission({
      raw: aiResult.raw,
      expectedDungeon: {
        bossNameFr: active.dungeon.boss_name_fr,
        bossNameEn: active.dungeon.boss_name_en,
        dungeonNameFr: active.dungeon.name_fr,
        dungeonNameEn: active.dungeon.name_en,
      },
      season: active.challenge.season,
      registeredName: registration.dofus_name,
      registeredClass: registration.dofus_class,
    });

    if (!validation.ok) {
      await reply({
        embeds: [
          {
            title: "🚫 Impossible de valider ta run !",
            description: [
              `Désolé **${registration.dofus_name}**, nos vérifications IA ont bloqué cette soumission :`,
              "",
              ...validation.reasonsFr.map((r) => `• ${r}`),
              "",
              `👉 *Corrige tes captures et relance \`/submit\`, ou demande ton unique changement de classe de la saison sur [l'Arène](${getAppUrl()}).*`,
            ].join("\n"),
            color: 0xff5c5c,
            thumbnail: active.dungeon.boss_image_url
              ? { url: active.dungeon.boss_image_url }
              : undefined,
            footer: {
              text: `Saison ${active.challenge.season} • Semaine ${active.challenge.week_number} • Boss attendu : ${active.dungeon.boss_name_fr}`,
            },
          },
        ],
      });
      return;
    }

    const result = await recordRunAndEvaluate({
      profile,
      dungeon: active.dungeon,
      challenge: active.challenge,
      durationSeconds: validation.durationSeconds,
      turns: validation.turns,
      score: null,
      dofusClass:
        registration.dofus_class ??
        validation.detectedClass ??
        profile.dofus_class,
      note,
      source: "discord",
      imageBytes: bytesResume,
      imageMimeType: checkResume.mimeType,
      awaitWebhooks: true,
    });

    const displayName = registration.dofus_name || profile.discord_nickname;
    const extras: string[] = [
      "🛡️ **Vérifié IA** : 3 onglets • Solo • Boss confirmé • Perso conforme",
    ];
    if (result.dethroned) extras.push("👑 **Couronne volée ! Tu passes #1 !**");
    if (result.brokeCrown) extras.push("🏆 **Nouveau record absolu sur ce donjon !**");

    await reply({
      embeds: [
        {
          title: `✅ GG ${displayName} ! Run validée & enregistrée !`,
          description: [
            `**${active.dungeon.name_fr}** — \`${formatDuration(result.run.duration_seconds)}\` • **${result.run.turns}T**${result.run.score !== null ? ` • **${result.run.score} pts**` : ""}`,
            result.run.note ? `> ${result.run.note}` : null,
            ...extras,
            "",
            `👉 [Voir le classement en direct](${getAppUrl()}/?week=${active.challenge.id})`,
          ]
            .filter((x) => x !== null)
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
