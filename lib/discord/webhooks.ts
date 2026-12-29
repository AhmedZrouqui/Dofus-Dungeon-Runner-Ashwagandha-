import { getDofusClassName } from "@/lib/data/classes";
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
  return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(
    /\/+$/,
    "",
  );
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

function buildChallengeAnnouncementEmbed(input: {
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
    `Affrontez **${dungeon.boss_name_fr}** dans **${dungeon.name_fr}** (*${dungeon.area_fr}*) !`,
  ];
  if (challenge.twist_fr?.trim()) {
    descriptionLines.push(`> ✨ **Twist :** ${challenge.twist_fr.trim()}`);
  }
  descriptionLines.push(
    "",
    `👉 **[⚔️ S'inscrire au défi](${joinUrl})**`,
    `📊 [Classement du défi](${eventBoardUrl})  •  🏆 [Classement général](${globalBoardUrl})`,
  );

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
      value: `**${dungeon.name_fr}**\nNiv. ${dungeon.level} • ${dungeon.area_fr}`,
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

  return {
    title: `🔥 Nouveau défi — ${challenge.title_fr}`,
    description: descriptionLines.join("\n"),
    color: 0x2ed573,
    thumbnail: dungeon.boss_image_url ? { url: dungeon.boss_image_url } : undefined,
    image: dungeon.boss_image_url ? { url: dungeon.boss_image_url } : undefined,
    fields,
    footer: { text: footerText },
    timestamp: new Date().toISOString(),
  };
}

async function postWebhook(
  webhookUrl: string | undefined,
  payload: Record<string, unknown>,
  wait = false,
): Promise<{ id?: string } | null> {
  const trimmed = webhookUrl?.trim();
  if (!trimmed) return null;

  try {
    const targetUrl = wait
      ? buildWebhookUrl(trimmed, "", { wait: "true" })
      : buildWebhookUrl(trimmed);
    const res = await fetch(targetUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(7000),
    });

    if (!res.ok) {
      console.warn(`Discord webhook returned HTTP ${res.status}`);
      return null;
    }

    if (wait) {
      return (await res.json()) as { id?: string };
    }
    return {};
  } catch (err) {
    console.warn("Discord webhook failed (non-blocking):", err);
    return null;
  }
}

async function patchWebhookMessage(
  webhookUrl: string | undefined,
  messageId: string,
  payload: Record<string, unknown>,
): Promise<boolean> {
  const trimmed = webhookUrl?.trim();
  if (!trimmed || !messageId) return false;

  try {
    const targetUrl = buildWebhookUrl(trimmed, `/messages/${messageId}`);
    const res = await fetch(targetUrl, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(7000),
    });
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

export async function sendChallengeLaunchedWebhook(
  challenge: WeeklyChallenge,
  dungeon: Dungeon,
  participants: AnnouncementParticipant[] = [],
): Promise<string | null> {
  const embed = buildChallengeAnnouncementEmbed({
    challenge,
    dungeon,
    participants,
  });

  const result = await postWebhook(
    process.env.DISCORD_WEBHOOK_URL,
    {
      username: "Ashwagandha Dungeon Runner",
      embeds: [embed],
    },
    true,
  );

  return result?.id ?? null;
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
    const embed = buildChallengeAnnouncementEmbed({
      challenge,
      dungeon,
      participants,
      latestJoiner,
    });
    const ok = await patchWebhookMessage(
      process.env.DISCORD_WEBHOOK_URL,
      challenge.discord_message_id,
      { embeds: [embed] },
    );
    if (ok) return;
  }

  // Fallback for older challenges without a stored discord_message_id
  if (latestJoiner) {
    await postWebhook(process.env.DISCORD_WEBHOOK_URL, {
      username: "Ashwagandha Dungeon Runner",
      embeds: [
        {
          title: `⚔️ ${latestJoiner.name} rejoint le défi !`,
          description: `**${latestJoiner.name}** (*${latestJoiner.classNameFr}*) vient de s'inscrire pour **${dungeon.name_fr}** !\nTotal inscrits : **${participants.length}**\n\n👉 [⚔️ S'inscrire aussi](${appUrl}/?week=${challenge.id}&join=1)`,
          color: 0x38bdf8,
          thumbnail: dungeon.boss_image_url
            ? { url: dungeon.boss_image_url }
            : undefined,
        },
      ],
    });
  }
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
}): Promise<void> {
  const scoreWebhookUrl = process.env.DISCORD_SCORE_WEBHOOK_URL;
  if (!scoreWebhookUrl?.trim()) {
    return;
  }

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
  } = input;

  const playerName = profile.dofus_name || profile.discord_nickname;
  const classNameFr = getDofusClassName(run.dofus_class ?? profile.dofus_class, "fr");
  const tier = getScoreTier(scoreBreakdown.total);

  const highlights: string[] = [];
  if (dethroned) highlights.push("👑 **Couronne Volée (#1) !**");
  if (brokeCrown) highlights.push("🏆 **Nouveau record absolu du donjon !**");
  for (const badge of newBadges) {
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
  descriptionParts.push(
    "",
    `📊 **[Classement de ce défi](${eventBoardUrl})**  •  🏆 **[Classement général](${globalBoardUrl})**`,
  );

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

  await postWebhook(scoreWebhookUrl, {
    username: "Ashwagandha Dungeon Runner",
    embeds: [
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
    ],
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

  await postWebhook(process.env.DISCORD_WEBHOOK_URL, {
    username: "Ashwagandha Dungeon Runner",
    embeds: [
      {
        title: "👑 Couronne volée !",
        description: `**${newName}** vient de détrôner **${oldName}** sur **${input.dungeon.name_fr}** !\n\n${stats.join("  •  ")}\n${input.deltaLabel}\n\n👉 [📊 Classement du défi](${appUrl}/?week=${input.challenge.id})  •  [🏆 Classement général](${appUrl}/leaderboard)`,
        color: 0xf5b942,
        thumbnail: input.dungeon.boss_image_url
          ? { url: input.dungeon.boss_image_url }
          : undefined,
      },
    ],
  });
}

export async function sendWeekClosedWebhook(input: {
  challenge: WeeklyChallenge;
  dungeon: Dungeon;
  results: WeeklyResultDraft[];
  profilesById: Record<string, Profile>;
}): Promise<void> {
  const appUrl = getAppUrl();
  const medals = ["🥇", "🥈", "🥉"];

  const lines = input.results.slice(0, 5).map((r) => {
    const profile = input.profilesById[r.profile_id];
    const name = profile?.dofus_name || profile?.discord_nickname || "Aventurier";
    const prefix = medals[r.rank - 1] ?? `#${r.rank}`;
    const crownTag = r.broke_crown ? " 👑 (+3 bonus)" : "";
    return `${prefix} **${name}** — **${r.points} pts**${crownTag}`;
  });

  await postWebhook(process.env.DISCORD_WEBHOOK_URL, {
    username: "Ashwagandha Dungeon Runner",
    embeds: [
      {
        title: `🏆 Podium final — Semaine ${input.challenge.week_number}`,
        description:
          lines.length > 0
            ? `${lines.join("\n")}\n\n👉 [📊 Classement du défi](${appUrl}/?week=${input.challenge.id})  •  [🏆 Classement général](${appUrl}/leaderboard)`
            : `Aucune run enregistrée cette semaine.\n\n👉 [🏆 Voir le classement général](${appUrl}/leaderboard)`,
        color: 0xff5c5c,
        thumbnail: input.dungeon.boss_image_url
          ? { url: input.dungeon.boss_image_url }
          : undefined,
        footer: {
          text: `${input.dungeon.name_fr} • Saison ${input.challenge.season}`,
        },
      },
    ],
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

  await postWebhook(process.env.DISCORD_WEBHOOK_URL, {
    username: "Ashwagandha Dungeon Runner",
    embeds: [
      {
        title: `⏳ Plus que 2 jours ! — ${input.dungeon.name_fr}`,
        description: `Deux jours avant la clôture de la **Semaine ${input.challenge.week_number}** !\n👉 [⚔️ S'inscrire / Envoyer sa run](${appUrl}/?week=${input.challenge.id})  •  [🏆 Classement général](${appUrl}/leaderboard)`,
        color: 0xff5c5c,
        thumbnail: input.dungeon.boss_image_url
          ? { url: input.dungeon.boss_image_url }
          : undefined,
        fields,
      },
    ],
  });
}
