export type GuildMemberResult =
  | {
      status: "member";
      discordId: string;
      username: string;
      nickname: string;
      avatarUrl: string | null;
      isAdmin: boolean;
      roles: string[];
    }
  | { status: "not_member" }
  | { status: "error"; message: string };

interface DiscordGuildMemberPayload {
  nick?: string | null;
  avatar?: string | null;
  roles?: string[];
  user?: {
    id: string;
    username: string;
    global_name?: string | null;
    avatar?: string | null;
  };
}

export function resolveIsAdmin(discordId: string, roles: string[]): boolean {
  const adminRoleId = process.env.DISCORD_ADMIN_ROLE_ID?.trim();
  if (adminRoleId && roles.includes(adminRoleId)) {
    return true;
  }

  const adminIdsRaw = process.env.ADMIN_DISCORD_IDS ?? "";
  const adminIds = adminIdsRaw
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  return adminIds.includes(discordId);
}

export function buildDiscordAvatarUrl(
  discordId: string,
  avatarHash: string | null | undefined,
): string | null {
  if (!avatarHash) return null;
  return `https://cdn.discordapp.com/avatars/${discordId}/${avatarHash}.png?size=128`;
}

export async function fetchGuildMember(
  discordUserId: string,
): Promise<GuildMemberResult> {
  const guildId = process.env.DISCORD_GUILD_ID?.trim();
  const botToken = process.env.DISCORD_BOT_TOKEN?.trim();

  if (!guildId || !botToken) {
    return {
      status: "error",
      message: "Missing DISCORD_GUILD_ID or DISCORD_BOT_TOKEN",
    };
  }

  try {
    const res = await fetch(
      `https://discord.com/api/v10/guilds/${guildId}/members/${discordUserId}`,
      {
        headers: {
          Authorization: `Bot ${botToken}`,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      },
    );

    if (res.status === 404) {
      return { status: "not_member" };
    }

    if (!res.ok) {
      return {
        status: "error",
        message: `Discord API returned ${res.status}`,
      };
    }

    const member = (await res.json()) as DiscordGuildMemberPayload;
    const user = member.user;
    if (!user) {
      return { status: "error", message: "Discord response missing user object" };
    }

    const roles = member.roles ?? [];
    const nickname =
      member.nick?.trim() ||
      user.global_name?.trim() ||
      user.username;

    return {
      status: "member",
      discordId: user.id,
      username: user.username,
      nickname,
      avatarUrl: buildDiscordAvatarUrl(user.id, member.avatar ?? user.avatar),
      isAdmin: resolveIsAdmin(user.id, roles),
      roles,
    };
  } catch (err) {
    return {
      status: "error",
      message: err instanceof Error ? err.message : "Unknown Discord API error",
    };
  }
}
