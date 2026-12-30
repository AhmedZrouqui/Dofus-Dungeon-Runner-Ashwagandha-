import { getDofusClassName } from "@/lib/data/classes";
import { getDifficultyInfo } from "@/lib/domain/difficulty";
import { getEffectiveScore } from "@/lib/domain/ranking";
import { getScoreTier, type RunScoreBreakdown } from "@/lib/domain/score";
import { formatDuration } from "@/lib/domain/time-parser";
import type {
  BadgeAward,
  BadgeKey,
  Dungeon,
  Profile,
  RankingMode,
  Run,
  WeeklyChallenge,
  WeeklyResultDraft,
} from "@/lib/domain/types";

function getAppUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000")
    .trim()
    .replace(/\/+$/, "");
  if (!raw) return "http://localhost:3000";
  if (raw.startsWith("http://") || raw.startsWith("https://")) {
    return raw;
  }
  return `https://${raw}`;
}

function rankingModeLabelFr(mode: RankingMode): string {
  if (mode === "turns") return "Moins de tours";
  if (mode === "score") return "Score auto (Temps + Tours)";
  return "Temps le plus rapide";
}

function buildWebhookUrl(
  rawUrl: string,
  pathSuffix = "",
  query?: Record<string, string>,
): string {
  const u = new URL(rawUrl.trim());
  u.pathname = `${u.pathname.replace(/\/+$/, "")}${pathSuffix}`;
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      u.searchParams.set(k, v);
    }
  }
  return u.toString();
}

interface LinkButtonDef {
  label: string;
  url: string;
  emoji?: string;
}

function buildButtonRow(buttons: LinkButtonDef[]) {
  return [
    {
      type: 1, // ACTION_ROW
      components: buttons.slice(0, 5).map((b) => ({
        type: 2, // BUTTON
        style: 5, // LINK
        label: b.label,
        url: b.url,
        ...(b.emoji ? { emoji: { name: b.emoji } } : {}),
      })),
    },
  ];
}

const channelIdCache = new Map<string, string>();

async function resolveChannelIdFromWebhook(
  webhookUrl: string | undefined,
): Promise<string | null> {
  const trimmed = webhookUrl?.trim();
  if (!trimmed) return null;

  const cached = channelIdCache.get(trimmed);
  if (cached) return cached;

  try {
    const res = await fetch(buildWebhookUrl(trimmed), {
      method: "GET",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { channel_id?: string };
    if (data.channel_id) {
      channelIdCache.set(trimmed, data.channel_id);
      return data.channel_id;
    }
    return null;
  } catch {
    return null;
  }
}

async function sendDiscordMessage(input: {
  webhookUrl: string | undefined;
  embeds: Record<string, unknown>[];
  buttons: LinkButtonDef[];
  fallbackLinksText: string;
}): Promise<string | null> {
  const botToken = process.env.DISCORD_BOT_TOKEN?.trim();
  const trimmedWebhook = input.webhookUrl?.trim();
  if (!trimmedWebhook) return null;

  // 1. Prefer Discord Bot API so native clickable Link Buttons render cleanly
  if (botToken) {
    const channelId = await resolveChannelIdFromWebhook(trimmedWebhook);
    if (channelId) {
      try {
        const res = await fetch(
          `https://discord.com/api/v10/channels/${channelId}/messages`,
          {
            method: "POST",
            headers: {
              Authorization: `Bot ${botToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              embeds: input.embeds,
              components: buildButtonRow(input.buttons),
            }),
            signal: AbortSignal.timeout(7000),
          },
        );

        if (res.ok) {
          const msg = (await res.json()) as { id?: string };
          return msg.id ?? null;
        }
        console.warn(
          `Discord Bot send returned HTTP ${res.status}, falling back to webhook`,
        );
      } catch (err) {
        console.warn("Discord Bot send failed, falling back to webhook:", err);
      }
    }
  }

  // 2. Fallback to Webhook POST (with clean https:// markdown links)
  try {
    const fallbackEmbeds = input.embeds.map((e, i) =>
      i === 0
        ? {
            ...e,
            description: `${String(e.description ?? "")}\n\n${input.fallbackLinksText}`,
          }
        : e,
    );
    const res = await fetch(
      buildWebhookUrl(trimmedWebhook, "", { wait: "true" }),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "Ashwagandha Dungeon Runner",
          embeds: fallbackEmbeds,
        }),
        signal: AbortSignal.timeout(7000),
      },
    );
    if (!res.ok) {
      console.warn(`Discord webhook returned HTTP ${res.status}`);
      return null;
    }
    const data = (await res.json()) as { id?: string };
    return data.id ?? null;
  } catch (err) {
    console.warn("Discord webhook failed (non-blocking):", err);
    return null;
  }
}

async function editDiscordMessage(input: {
  webhookUrl: string | undefined;
  messageId: string;
  embeds: Record<string, unknown>[];
  buttons: LinkButtonDef[];
  fallbackLinksText: string;
}): Promise<boolean> {
  const botToken = process.env.DISCORD_BOT_TOKEN?.trim();
  const trimmedWebhook = input.webhookUrl?.trim();
  if (!trimmedWebhook || !input.messageId) return false;

  // 1. Prefer Bot API edit (preserves native Link Buttons)
  if (botToken) {
    const channelId = await resolveChannelIdFromWebhook(trimmedWebhook);
    if (channelId) {
      try {
        const res = await fetch(
          `https://discord.com/api/v10/channels/${channelId}/messages/${input.messageId}`,
          {
            method: "PATCH",
            headers: {
              Authorization: `Bot ${botToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              embeds: input.embeds,
              components: buildButtonRow(input.buttons),
            }),
            signal: AbortSignal.timeout(7000),
          },
        );
        if (res.ok) return true;
        console.warn(`Discord Bot PATCH returned HTTP ${res.status}`);
      } catch (err) {
        console.warn("Discord Bot PATCH failed:", err);
      }
    }
  }

  // 2. Fallback to Webhook PATCH (for older webhook-authored messages)
  try {
    const fallbackEmbeds = input.embeds.map((e, i) =>
      i === 0
        ? {
            ...e,
            description: `${String(e.description ?? "")}\n\n${input.fallbackLinksText}`,
          }
        : e,
    );
    const res = await fetch(
      buildWebhookUrl(trimmedWebhook, `/messages/${input.messageId}`),
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ embeds: fallbackEmbeds }),
        signal: AbortSignal.timeout(7000),
      },
    );
    if (!res.ok) {
      console.warn(`Discord webhook PATCH returned HTTP ${res.status}`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("Discord webhook PATCH failed (non-blocking):", err);
    return false;
  }
}

const BADGE_LABEL_FR: Record<BadgeKey, string> = {
  first_blood: "⚡ Premier Sang",
  crown_stealer: "👑 Voleur de Couronne",
  photo_finish: "⏰ Sur le Fil",
  grinder: "🔥 Acharné",
  explorer_5: "🗺️ Explorateur (5)",
  explorer_15: "🧭 Aventurier (15)",
  explorer_30: "🏆 Légende (30)",
};

export interface AnnouncementParticipant {
  name: string;
  classNameFr: string;
}

function buildChallengeAnnouncementContent(input: {
  challenge: WeeklyChallenge;
  dungeon: Dungeon;
  participants: AnnouncementParticipant[];
  latestJoiner?: AnnouncementParticipant;
}) {
  const { challenge, dungeon, participants, latestJoiner } = input;
  const appUrl = getAppUrl();
  const endsUnix = Math.floor(Date.parse(challenge.ends_at) / 1000);
  const joinUrl = `${appUrl}/?week=${challenge.id}&join=1`;
  const eventBoardUrl = `${appUrl}/?week=${challenge.id}`;
  const globalBoardUrl = `${appUrl}/leaderboard`;

  const descriptionLines = [
    `🎉 **Nouvelle semaine, nouveau boss !** Préparez vos stuffs et venez défier **${dungeon.boss_name_fr}** dans **${dungeon.name_fr}** (*${dungeon.area_fr}*) !`,
  ];
  if (challenge.twist_fr?.trim()) {
    descriptionLines.push(`> ✨ **Twist :** ${challenge.twist_fr.trim()}`);
  }

  const diffInfo = getDifficultyInfo(dungeon.difficulty);
  const diffLine = diffInfo
    ? diffInfo.isImpossible
      ? `\n💀 **IMPOSSIBLE**`
      : `\n⭐ ${diffInfo.stars}/10 — *${diffInfo.label}*`
    : "";

  const enrolledText =
    participants.length > 0
      ? participants
          .slice(0, 25)
          .map((p) => `• **${p.name}** *(${p.classNameFr})*`)
          .join("\n")
      : "*Aucun aventurier inscrit pour l'instant… Sois le premier !*";

  const fields = [
    {
      name: "🏰 Donjon",
      value: `**${dungeon.name_fr}**\nNiv. ${dungeon.level} • ${dungeon.area_fr}${diffLine}`,
      inline: true,
    },
    {
      name: "📊 Classement",
      value: rankingModeLabelFr(challenge.ranking_mode),
      inline: true,
    },
    {
      name: "⏳ Fin du défi",
      value: `<t:${endsUnix}:R>\n(<t:${endsUnix}:f>)`,
      inline: true,
    },
    {
      name: `⚔️ Inscrits (${participants.length})`,
      value: enrolledText.slice(0, 1024),
      inline: false,
    },
  ];

  const footerText = latestJoiner
    ? `Dernier inscrit : ${latestJoiner.name} (${latestJoiner.classNameFr}) • S${challenge.season} Sem. ${challenge.week_number}`
    : `Saison ${challenge.season} • Semaine ${challenge.week_number} • /join ou /submit sur Discord`;

  const embed = {
    title: `🔥 Nouveau défi — ${challenge.title_fr}`,
    description: descriptionLines.join("\n"),
    color: 0x2ed573,
    thumbnail: dungeon.boss_image_url ? { url: dungeon.boss_image_url } : undefined,
    fields,
    footer: { text: footerText },
    timestamp: new Date().toISOString(),
  };

  const buttons: LinkButtonDef[] = [
    { label: "S'inscrire au défi", url: joinUrl, emoji: "⚔️" },
    { label: "Classement du défi", url: eventBoardUrl, emoji: "📊" },
    { label: "Classement général", url: globalBoardUrl, emoji: "🏆" },
  ];

  const fallbackLinksText = `👉 **[S'inscrire au défi](${joinUrl})** • **[Classement du défi](${eventBoardUrl})** • **[Classement général](${globalBoardUrl})**`;

  return { embed, buttons, fallbackLinksText };
}

export async function sendChallengeLaunchedWebhook(
  challenge: WeeklyChallenge,
  dungeon: Dungeon,
  participants: AnnouncementParticipant[] = [],
): Promise<string | null> {
  const { embed, buttons, fallbackLinksText } = buildChallengeAnnouncementContent({
    challenge,
    dungeon,
    participants,
  });

  return sendDiscordMessage({
    webhookUrl: process.env.DISCORD_WEBHOOK_URL,
    embeds: [embed],
    buttons,
    fallbackLinksText,
  });
}

export async function updateChallengeAnnouncementWebhook(input: {
  challenge: WeeklyChallenge;
  dungeon: Dungeon;
  participants: AnnouncementParticipant[];
  latestJoiner?: AnnouncementParticipant;
}): Promise<void> {
  const { challenge, dungeon, participants, latestJoiner } = input;
  const appUrl = getAppUrl();

  if (challenge.discord_message_id) {
    const { embed, buttons, fallbackLinksText } =
      buildChallengeAnnouncementContent({
        challenge,
        dungeon,
        participants,
        latestJoiner,
      });

    const ok = await editDiscordMessage({
      webhookUrl: process.env.DISCORD_WEBHOOK_URL,
      messageId: challenge.discord_message_id,
      embeds: [embed],
      buttons,
      fallbackLinksText,
    });
    if (ok) return;
  }

  if (latestJoiner) {
    const joinUrl = `${appUrl}/?week=${challenge.id}&join=1`;
    const eventBoardUrl = `${appUrl}/?week=${challenge.id}`;
    await sendDiscordMessage({
      webhookUrl: process.env.DISCORD_WEBHOOK_URL,
      embeds: [
        {
          title: `⚔️ ${latestJoiner.name} rejoint le défi !`,
          description: `**${latestJoiner.name}** (*${latestJoiner.classNameFr}*) vient de s'inscrire pour **${dungeon.name_fr}** !\nTotal inscrits : **${participants.length}**`,
          color: 0x38bdf8,
          thumbnail: dungeon.boss_image_url
            ? { url: dungeon.boss_image_url }
            : undefined,
        },
      ],
      buttons: [
        { label: "S'inscrire aussi", url: joinUrl, emoji: "⚔️" },
        { label: "Classement du défi", url: eventBoardUrl, emoji: "📊" },
      ],
      fallbackLinksText: `👉 **[S'inscrire aussi](${joinUrl})** • **[Classement du défi](${eventBoardUrl})**`,
    });
  }
}

export interface ClassementStandingLine {
  rank: number;
  name: string;
  classNameFr: string;
  score: number;
  durationSeconds: number;
  turns: number;
  isCurrentPlayer: boolean;
}

export async function sendRunSubmittedWebhook(input: {
  run: Run;
  profile: Profile;
  dungeon: Dungeon;
  challenge: WeeklyChallenge | null;
  scoreBreakdown: RunScoreBreakdown;
  currentRank: number | null;
  totalPlayers: number | null;
  dethroned: boolean;
  brokeCrown: boolean;
  newBadges: BadgeAward[];
  screenshotUrl: string;
  updatedStandings?: ClassementStandingLine[];
}): Promise<void> {
  const scoreWebhookUrl = process.env.DISCORD_SCORE_WEBHOOK_URL;
  if (!scoreWebhookUrl?.trim()) return;

  const appUrl = getAppUrl();
  const {
    run,
    profile,
    dungeon,
    challenge,
    scoreBreakdown,
    currentRank,
    totalPlayers,
    dethroned,
    brokeCrown,
    newBadges,
    screenshotUrl,
    updatedStandings,
  } = input;

  const playerName = profile.dofus_name || profile.discord_nickname;
  const classNameFr = getDofusClassName(run.dofus_class ?? profile.dofus_class, "fr");
  const tier = getScoreTier(scoreBreakdown.total);

  const highlights: string[] = [];
  if (dethroned) highlights.push("👑 **Couronne Volée (#1) !**");
  if (brokeCrown) highlights.push("🏆 **Nouveau record absolu du donjon !**");
  for (const badge of newBadges) {
    if (dethroned && badge.badge_key === "crown_stealer") continue;
    const label = BADGE_LABEL_FR[badge.badge_key];
    if (label && !highlights.includes(label)) {
      highlights.push(label);
    }
  }

  const eventBoardUrl = challenge
    ? `${appUrl}/?week=${challenge.id}`
    : `${appUrl}/dungeons/${dungeon.slug}`;
  const globalBoardUrl = `${appUrl}/leaderboard`;

  const descriptionParts = [
    `# ${tier.emoji} **${scoreBreakdown.total} / 1000 pts** — *${tier.labelFr}*`,
    `*(⏱️ ${scoreBreakdown.timeScore} pts temps  +  🔄 ${scoreBreakdown.turnsScore} pts tours)*`,
  ];
  if (run.note?.trim()) {
    descriptionParts.push(`> « ${run.note.trim()} »`);
  }

  const fields = [
    { name: "🏰 Donjon", value: `${dungeon.name_fr}\n*(Niv. ${dungeon.level})*`, inline: true },
    { name: "🎭 Classe", value: classNameFr, inline: true },
    {
      name: "⏱️ Temps / Tours",
      value: `\`${formatDuration(run.duration_seconds)}\` • **${run.turns}T**`,
      inline: true,
    },
  ];

  if (challenge && currentRank !== null && totalPlayers !== null) {
    fields.push({
      name: "📈 Rang sur le défi",
      value: `**#${currentRank}** / ${totalPlayers}`,
      inline: true,
    });
  }

  fields.push({
    name: "📤 Source",
    value: run.source === "discord" ? "Discord (/submit)" : "Site Web",
    inline: true,
  });

  if (highlights.length > 0) {
    fields.push({
      name: "✨ Exploits & Badges",
      value: highlights.join(" • "),
      inline: false,
    });
  }

  const hasPublicImage =
    screenshotUrl.startsWith("http://") || screenshotUrl.startsWith("https://");

  const embeds: Record<string, unknown>[] = [
    {
      title: `⚔️ ${playerName} a terminé ${dungeon.name_fr} !`,
      description: descriptionParts.join("\n"),
      color: dethroned
        ? 0xf5b942
        : scoreBreakdown.total >= 680
          ? 0x38bdf8
          : 0x2ed573,
      thumbnail: dungeon.boss_image_url ? { url: dungeon.boss_image_url } : undefined,
      image: hasPublicImage ? { url: screenshotUrl } : undefined,
      fields,
      footer: {
        text: challenge
          ? `Saison ${challenge.season} • Semaine ${challenge.week_number} • L'ordre d'arrivée ne change pas le score`
          : `Tentative hors-saison • Passeport des Donjons`,
      },
      timestamp: run.created_at,
    },
  ];

  if (challenge && updatedStandings && updatedStandings.length > 0) {
    const medals = ["🥇", "🥈", "🥉"];
    const podiumRows = updatedStandings.slice(0, 3).map((row) => {
      const medal = medals[row.rank - 1] ?? `**#${row.rank}**`;
      const marker = row.isCurrentPlayer ? " ⬅️" : "";
      return `${medal} **${row.name}** *(${row.classNameFr})* — **${row.score} pts** • \`${formatDuration(row.durationSeconds)}\` • ${row.turns}T${marker}`;
    });
    const restRows = updatedStandings.slice(3, 20).map((row) => {
      const marker = row.isCurrentPlayer ? " ⬅️" : "";
      return `**#${row.rank}** **${row.name}** *(${row.classNameFr})* — **${row.score} pts** • \`${formatDuration(row.durationSeconds)}\` • ${row.turns}T${marker}`;
    });

    const boardSections = [
      "**__Podium__**",
      ...podiumRows,
    ];
    if (restRows.length > 0) {
      boardSections.push("", "**__Classement__**", ...restRows);
    }

    embeds.push({
      title: `🏆 Podium & Classement en direct — ${dungeon.name_fr}`,
      description: boardSections.join("\n").slice(0, 4096),
      color: 0xf5b942,
      footer: {
        text: `Saison ${challenge.season} • Semaine ${challenge.week_number} • ${updatedStandings.length} joueur(s) classé(s)`,
      },
    });
  }

  await sendDiscordMessage({
    webhookUrl: scoreWebhookUrl,
    embeds,
    buttons: [
      { label: "Classement de ce défi", url: eventBoardUrl, emoji: "📊" },
      { label: "Classement général", url: globalBoardUrl, emoji: "🏆" },
    ],
    fallbackLinksText: `📊 **[Classement de ce défi](${eventBoardUrl})**  •  🏆 **[Classement général](${globalBoardUrl})**`,
  });
}

export async function sendDethronedWebhook(input: {
  challenge: WeeklyChallenge;
  dungeon: Dungeon;
  newLeader: Profile;
  previousLeader: Profile;
  durationSeconds: number;
  turns: number;
  score: number | null;
  deltaLabel: string;
}): Promise<void> {
  const appUrl = getAppUrl();
  const eventBoardUrl = `${appUrl}/?week=${input.challenge.id}`;
  const globalBoardUrl = `${appUrl}/leaderboard`;
  const newName = input.newLeader.dofus_name || input.newLeader.discord_nickname;
  const oldName =
    input.previousLeader.dofus_name || input.previousLeader.discord_nickname;

  const stats = [
    `⏱️ **${formatDuration(input.durationSeconds)}**`,
    `🔄 **${input.turns}T**`,
  ];
  if (input.score !== null) {
    stats.push(`🎯 **${input.score} pts**`);
  }

  await sendDiscordMessage({
    webhookUrl: process.env.DISCORD_WEBHOOK_URL,
    embeds: [
      {
        title: "👑 Couronne volée !",
        description: `**${newName}** vient de détrôner **${oldName}** sur **${input.dungeon.name_fr}** !\n\n${stats.join("  •  ")}\n${input.deltaLabel}`,
        color: 0xf5b942,
        thumbnail: input.dungeon.boss_image_url
          ? { url: input.dungeon.boss_image_url }
          : undefined,
      },
    ],
    buttons: [
      { label: "Classement du défi", url: eventBoardUrl, emoji: "📊" },
      { label: "Classement général", url: globalBoardUrl, emoji: "🏆" },
    ],
    fallbackLinksText: `📊 **[Classement du défi](${eventBoardUrl})**  •  🏆 **[Classement général](${globalBoardUrl})**`,
  });
}

export async function sendWeekEndedAnnouncementWebhook(input: {
  challenge: WeeklyChallenge;
  dungeon: Dungeon;
  winnerName: string | null;
  winnerClassFr: string | null;
  winnerScore: number | null;
  totalPlayers: number;
  totalRuns: number;
}): Promise<void> {
  const appUrl = getAppUrl();
  const eventBoardUrl = `${appUrl}/?week=${input.challenge.id}`;
  const globalBoardUrl = `${appUrl}/leaderboard`;

  const description = input.winnerName
    ? [
        `Le rideau tombe sur **${input.dungeon.name_fr}** (**${input.challenge.title_fr}**) !`,
        "",
        `👑 **Champion de la semaine : ${input.winnerName}**${input.winnerClassFr ? ` *(${input.winnerClassFr})*` : ""}${input.winnerScore !== null ? ` — **${input.winnerScore} pts**` : ""}`,
        `⚔️ **${input.totalPlayers}** aventurier(s) • **${input.totalRuns}** tentative(s) envoyée(s) !`,
        "",
        "GG à toute la guilde ! Le classement final complet vient d'être publié dans le salon classement 🏆",
      ].join("\n")
    : `Le rideau tombe sur **${input.dungeon.name_fr}**… et personne n'a osé affronter **${input.dungeon.boss_name_fr}** cette semaine ! 😅`;

  await sendDiscordMessage({
    webhookUrl: process.env.DISCORD_WEBHOOK_URL,
    embeds: [
      {
        title: `🏁 Clap de fin — Semaine ${input.challenge.week_number} terminée !`,
        description,
        color: 0xff5c5c,
        thumbnail: input.dungeon.boss_image_url
          ? { url: input.dungeon.boss_image_url }
          : undefined,
        footer: {
          text: `${input.dungeon.name_fr} • Saison ${input.challenge.season}`,
        },
        timestamp: new Date().toISOString(),
      },
    ],
    buttons: [
      { label: "Voir le classement final", url: eventBoardUrl, emoji: "📊" },
      { label: "Classement général", url: globalBoardUrl, emoji: "🏆" },
    ],
    fallbackLinksText: `📊 **[Voir le classement final](${eventBoardUrl})**  •  🏆 **[Classement général](${globalBoardUrl})**`,
  });
}

export async function sendWeekFinalClassementWebhook(input: {
  challenge: WeeklyChallenge;
  dungeon: Dungeon;
  results: WeeklyResultDraft[];
  runsById: Record<string, Run>;
  profilesById: Record<string, Profile>;
  firstFinisherName: string | null;
  lastFinisherName: string | null;
}): Promise<void> {
  const appUrl = getAppUrl();
  const eventBoardUrl = `${appUrl}/?week=${input.challenge.id}`;
  const globalBoardUrl = `${appUrl}/leaderboard`;
  const medals = ["🥇", "🥈", "🥉"];

  const lines = input.results.slice(0, 10).map((r) => {
    const profile = input.profilesById[r.profile_id];
    const run = input.runsById[r.best_run_id];
    const name = profile?.dofus_name || profile?.discord_nickname || "Aventurier";
    const classNameFr = getDofusClassName(
      run?.dofus_class ?? profile?.dofus_class,
      "fr",
    );
    const prefix = medals[r.rank - 1] ?? `**#${r.rank}**`;
    const score = run ? getEffectiveScore(run) : 0;
    const tier = getScoreTier(score);
    const runStats = run
      ? ` — ${tier.emoji} **${score} pts** • \`${formatDuration(run.duration_seconds)}\` • ${run.turns}T`
      : ` — **${r.points} pts**`;
    const crownTag = r.broke_crown ? " 👑 Record absolu" : "";
    return `${prefix} **${name}** *(${classNameFr})*${runStats}${crownTag}`;
  });

  const fields: Array<{ name: string; value: string; inline: boolean }> = [];
  if (input.firstFinisherName || input.lastFinisherName) {
    if (input.firstFinisherName) {
      fields.push({
        name: "⚡ Premier arrivé",
        value: `**${input.firstFinisherName}**`,
        inline: true,
      });
    }
    if (input.lastFinisherName) {
      fields.push({
        name: "🐢 Dernier arrivé",
        value: `**${input.lastFinisherName}**`,
        inline: true,
      });
    }
  }

  const targetWebhook =
    process.env.DISCORD_SCORE_WEBHOOK_URL?.trim() ||
    process.env.DISCORD_WEBHOOK_URL;

  await sendDiscordMessage({
    webhookUrl: targetWebhook,
    embeds: [
      {
        title: `🏆 Classement Final — Semaine ${input.challenge.week_number} (${input.dungeon.name_fr})`,
        description:
          lines.length > 0
            ? `${lines.join("\n")}\n\n🎉 *Bravo à tous les participants, direction la prochaine semaine !*`
            : "Aucune run enregistrée cette semaine… Le boss s'est endormi ! 😴",
        color: 0xf5b942,
        thumbnail: input.dungeon.boss_image_url
          ? { url: input.dungeon.boss_image_url }
          : undefined,
        fields,
        footer: {
          text: `Saison ${input.challenge.season} • Semaine ${input.challenge.week_number} • L'ordre d'arrivée ne change pas le score`,
        },
        timestamp: new Date().toISOString(),
      },
    ],
    buttons: [
      { label: "Classement de ce défi", url: eventBoardUrl, emoji: "📊" },
      { label: "Classement général", url: globalBoardUrl, emoji: "🏆" },
    ],
    fallbackLinksText: `📊 **[Classement de ce défi](${eventBoardUrl})**  •  🏆 **[Classement général](${globalBoardUrl})**`,
  });
}

export async function sendTwoDayReminderWebhook(input: {
  challenge: WeeklyChallenge;
  dungeon: Dungeon;
  leaderName: string | null;
  leaderScore: number | null;
  submittedCount: number;
  pendingNames: string[];
}): Promise<void> {
  const appUrl = getAppUrl();
  const joinUrl = `${appUrl}/?week=${input.challenge.id}&join=1`;
  const eventBoardUrl = `${appUrl}/?week=${input.challenge.id}`;
  const globalBoardUrl = `${appUrl}/leaderboard`;
  const endsUnix = Math.floor(Date.parse(input.challenge.ends_at) / 1000);

  const fields = [
    { name: "Fin du défi", value: `<t:${endsUnix}:R>`, inline: true },
    { name: "Runs envoyées", value: `${input.submittedCount}`, inline: true },
  ];

  if (input.leaderName && input.leaderScore !== null) {
    fields.push({
      name: "👑 Leader actuel",
      value: `**${input.leaderName}** (${input.leaderScore} pts)`,
      inline: true,
    });
  }

  if (input.pendingNames.length > 0) {
    fields.push({
      name: "😴 En attente de leur run",
      value: input.pendingNames.slice(0, 15).join(", "),
      inline: false,
    });
  }

  await sendDiscordMessage({
    webhookUrl: process.env.DISCORD_WEBHOOK_URL,
    embeds: [
      {
        title: `⏳ Plus que 2 jours ! — ${input.dungeon.name_fr}`,
        description: `Deux jours avant la clôture de la **Semaine ${input.challenge.week_number}** !`,
        color: 0xff5c5c,
        thumbnail: input.dungeon.boss_image_url
          ? { url: input.dungeon.boss_image_url }
          : undefined,
        fields,
      },
    ],
    buttons: [
      { label: "S'inscrire / Jouer", url: joinUrl, emoji: "⚔️" },
      { label: "Classement du défi", url: eventBoardUrl, emoji: "📊" },
      { label: "Classement général", url: globalBoardUrl, emoji: "🏆" },
    ],
    fallbackLinksText: `👉 **[S'inscrire / Jouer](${joinUrl})** • **[Classement du défi](${eventBoardUrl})** • **[Classement général](${globalBoardUrl})**`,
  });
}
