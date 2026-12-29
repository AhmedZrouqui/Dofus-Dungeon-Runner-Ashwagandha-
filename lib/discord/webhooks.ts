import { formatDuration } from "@/lib/domain/time-parser";
import type { Dungeon, Profile, RankingMode, WeeklyChallenge, WeeklyResultDraft } from "@/lib/domain/types";

function getAppUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(
    /\/+$/,
    "",
  );
}

function rankingModeLabelFr(mode: RankingMode): string {
  if (mode === "turns") return "Moins de tours";
  if (mode === "score") return "Meilleur score";
  return "Temps le plus rapide";
}

async function postWebhook(payload: Record<string, unknown>): Promise<void> {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL?.trim();
  if (!webhookUrl) return;

  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) {
      console.warn(`Discord webhook returned HTTP ${res.status}`);
    }
  } catch (err) {
    console.warn("Discord webhook failed (non-blocking):", err);
  }
}

export async function sendChallengeLaunchedWebhook(
  challenge: WeeklyChallenge,
  dungeon: Dungeon,
): Promise<void> {
  const appUrl = getAppUrl();
  const endsUnix = Math.floor(Date.parse(challenge.ends_at) / 1000);

  const fields = [
    { name: "Donjon", value: `${dungeon.name_fr} (Niv. ${dungeon.level})`, inline: true },
    { name: "Classement", value: rankingModeLabelFr(challenge.ranking_mode), inline: true },
    { name: "Fin du défi", value: `<t:${endsUnix}:R>`, inline: true },
  ];

  if (challenge.twist_fr?.trim()) {
    fields.push({
      name: "Twist de la semaine",
      value: challenge.twist_fr.trim(),
      inline: false,
    });
  }

  await postWebhook({
    username: "Ashwagandha Dungeon Runner",
    embeds: [
      {
        title: `🔥 Nouveau défi de la semaine — ${challenge.title_fr}`,
        description: `Rendez-vous dans l'arène pour affronter **${dungeon.boss_name_fr}** !\n\n👉 [Je participe !](${appUrl})`,
        color: 0x2ed573,
        thumbnail: dungeon.boss_image_url ? { url: dungeon.boss_image_url } : undefined,
        fields,
        footer: {
          text: `Saison ${challenge.season} • Semaine ${challenge.week_number} • /join ou /submit sur Discord`,
        },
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

  await postWebhook({
    username: "Ashwagandha Dungeon Runner",
    embeds: [
      {
        title: "👑 Couronne volée !",
        description: `**${newName}** vient de détrôner **${oldName}** sur **${input.dungeon.name_fr}** !\n\n${stats.join("  •  ")}\n${input.deltaLabel}\n\n👉 [Voir la preuve & réagir](${appUrl})`,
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

  await postWebhook({
    username: "Ashwagandha Dungeon Runner",
    embeds: [
      {
        title: `🏆 Podium final — Semaine ${input.challenge.week_number}`,
        description:
          lines.length > 0
            ? `${lines.join("\n")}\n\n👉 [Voir le Panthéon complet](${appUrl}/leaderboard)`
            : `Aucune run enregistrée cette semaine.\n\n👉 [Voir le Panthéon](${appUrl}/leaderboard)`,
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

  await postWebhook({
    username: "Ashwagandha Dungeon Runner",
    embeds: [
      {
        title: `⏳ Plus que 2 jours ! — ${input.dungeon.name_fr}`,
        description: `Deux jours avant la clôture de la **Semaine ${input.challenge.week_number}** !\nBalancez vos captures sur [le site](${appUrl}) ou via \`/submit\` avant la fin du chrono !`,
        color: 0xff5c5c,
        thumbnail: input.dungeon.boss_image_url
          ? { url: input.dungeon.boss_image_url }
          : undefined,
        fields,
      },
    ],
  });
}
