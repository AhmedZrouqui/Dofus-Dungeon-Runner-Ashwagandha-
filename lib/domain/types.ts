export type Locale = "fr" | "en";

export type RankingMode = "time" | "turns" | "score";

export type ChallengeStatus = "upcoming" | "active" | "closed";

export type SeasonStatus = "active" | "closed";

export type ClassChangeRequestStatus = "pending" | "approved" | "rejected";

export type RunSource = "web" | "discord";

export const REACTION_EMOJIS = ["🔥", "💀", "👑", "😂", "🍀", "👏"] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

export const BADGE_KEYS = [
  "first_blood",
  "crown_stealer",
  "photo_finish",
  "grinder",
  "explorer_5",
  "explorer_15",
  "explorer_30",
] as const;
export type BadgeKey = (typeof BADGE_KEYS)[number];

export const DOFUS_CLASS_SLUGS = [
  "iop",
  "cra",
  "eniripsa",
  "feca",
  "osamodas",
  "enutrof",
  "sram",
  "xelor",
  "ecaflip",
  "sadida",
  "sacrier",
  "pandawa",
  "rogue",
  "masqueraider",
  "foggernaut",
  "eliotrope",
  "huppermage",
  "ouginak",
  "forgelance",
  "bellaphone",
] as const;
export type DofusClassSlug = (typeof DOFUS_CLASS_SLUGS)[number];

export interface Profile {
  id: string;
  auth_user_id: string | null;
  discord_id: string;
  discord_username: string;
  discord_nickname: string;
  discord_avatar_url: string | null;
  dofus_name: string | null;
  dofus_class: DofusClassSlug | null;
  dofus_server: string | null;
  locale: Locale;
  is_admin: boolean;
  created_at: string;
  updated_at: string;
}

export interface Dungeon {
  id: number;
  slug: string;
  name_fr: string;
  name_en: string;
  boss_name_fr: string;
  boss_name_en: string;
  area_fr: string;
  area_en: string;
  level: number;
  difficulty?: number | null;
  boss_image_url: string | null;
}

export interface Season {
  season: number;
  title_fr: string;
  title_en: string;
  status: SeasonStatus;
  started_at: string;
  ended_at: string | null;
  created_at: string;
}

export interface SeasonRegistration {
  season: number;
  profile_id: string;
  dofus_name: string;
  dofus_class: DofusClassSlug | null;
  class_change_used: boolean;
  joined_at: string;
  updated_at: string;
}

export interface SeasonClassChangeRequest {
  id: string;
  season: number;
  profile_id: string;
  from_name: string | null;
  from_class: DofusClassSlug | null;
  to_name: string;
  to_class: DofusClassSlug;
  reason: string | null;
  status: ClassChangeRequestStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface WeeklyChallenge {
  id: string;
  season: number;
  week_number: number;
  dungeon_id: number;
  title_fr: string;
  title_en: string;
  twist_fr: string | null;
  twist_en: string | null;
  ranking_mode: RankingMode;
  starts_at: string;
  ends_at: string;
  status: ChallengeStatus;
  reminder_2d_sent?: boolean;
  discord_message_id?: string | null;
  created_by: string | null;
  created_at: string;
}

export interface ChallengeParticipantEntry {
  profile: Profile;
  dofus_name: string | null;
  dofus_class: DofusClassSlug | null;
}

export interface CharacterPreset {
  dofus_name: string;
  dofus_class: DofusClassSlug;
}

export interface Run {
  id: string;
  profile_id: string;
  dungeon_id: number;
  challenge_id: string | null;
  duration_seconds: number;
  turns: number;
  score: number | null;
  dofus_class: DofusClassSlug | null;
  screenshot_path: string;
  note: string | null;
  source: RunSource;
  created_at: string;
}

export interface RankableRun {
  id: string;
  profile_id: string;
  dungeon_id: number;
  challenge_id: string | null;
  duration_seconds: number;
  turns: number;
  score: number | null;
  created_at: string;
}

export interface RankedEntry<T extends RankableRun = RankableRun> {
  rank: number;
  profileId: string;
  bestRun: T;
  attemptCount: number;
}

export interface WeeklyResultDraft {
  challenge_id: string;
  profile_id: string;
  best_run_id: string;
  rank: number;
  points: number;
  broke_crown: boolean;
}

export interface BadgeAward {
  profile_id: string;
  badge_key: BadgeKey;
  challenge_id: string | null;
}
