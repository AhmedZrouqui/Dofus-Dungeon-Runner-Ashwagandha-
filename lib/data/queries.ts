import {
  findDungeonCrown,
  getEffectiveScore,
  rankChallengeRuns,
} from "@/lib/domain/ranking";
import {
  computeSeasonStreaks,
  getSeasonCatchupStatus,
  type SeasonCatchupStatus,
  type SeasonStreakInfo,
} from "@/lib/domain/seasons";
import type {
  BadgeKey,
  ChallengeParticipantEntry,
  CharacterPreset,
  DofusClassSlug,
  Dungeon,
  Profile,
  RankedEntry,
  ReactionEmoji,
  Run,
  Season,
  SeasonClassChangeRequest,
  SeasonRegistration,
  WeeklyChallenge,
} from "@/lib/domain/types";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getScreenshotPublicUrl, isSupabaseConfigured } from "@/lib/supabase/env";
import {
  DEMO_BADGES,
  DEMO_CHALLENGES,
  DEMO_CLASS_CHANGE_REQUESTS,
  DEMO_DUNGEONS,
  DEMO_PARTICIPANTS,
  DEMO_PROFILES,
  DEMO_REACTIONS,
  DEMO_RUNS,
  DEMO_SEASON_REGISTRATIONS,
  DEMO_SEASONS,
} from "./demo";

export interface ReactionSummary {
  emoji: ReactionEmoji;
  count: number;
  reactedByMe: boolean;
}

export interface HydratedRun extends Run {
  profile: Profile | null;
  dungeon: Dungeon | null;
  screenshotUrl: string;
  reactions: ReactionSummary[];
}

export interface SeasonWeekSummary {
  challenge: WeeklyChallenge;
  dungeon: Dungeon | null;
  winnerName: string | null;
  winnerScore: number | null;
  playerCount: number;
}

export interface SeasonRegistrationEntry extends SeasonRegistration {
  profile: Profile;
}

export interface ArenaData {
  isDemoMode: boolean;
  challenges: WeeklyChallenge[];
  selectedChallenge: WeeklyChallenge | null;
  dungeon: Dungeon | null;
  participants: Profile[];
  participantEntries: ChallengeParticipantEntry[];
  currentParticipant: ChallengeParticipantEntry | null;
  characterPresets: CharacterPreset[];
  isJoined: boolean;
  ranked: RankedEntry<Run>[];
  profilesById: Record<string, Profile>;
  feedRuns: HydratedRun[];
  dungeonsById: Record<number, Dungeon>;
  currentSeason: Season;
  selectedSeason: Season;
  isViewingArchivedSeason: boolean;
  seasonChallenges: WeeklyChallenge[];
  weekSummaries: SeasonWeekSummary[];
  seasonRegistrations: SeasonRegistrationEntry[];
  currentSeasonRegistration: SeasonRegistration | null;
  pendingClassChange: SeasonClassChangeRequest | null;
  catchupStatus: SeasonCatchupStatus;
  streaksByProfileId: Record<string, SeasonStreakInfo>;
}

function makeDefaultSeason(seasonNumber = 1): Season {
  const now = new Date().toISOString();
  return {
    season: seasonNumber,
    title_fr: `Saison ${seasonNumber}`,
    title_en: `Season ${seasonNumber}`,
    status: "active",
    started_at: now,
    ended_at: null,
    created_at: now,
  };
}

function resolveActiveSeason(
  seasons: Season[],
  challenges: WeeklyChallenge[],
): Season {
  const active = seasons.find((s) => s.status === "active");
  if (active) return active;
  const maxChallengeSeason = challenges.reduce(
    (max, ch) => Math.max(max, ch.season),
    0,
  );
  if (maxChallengeSeason > 0) {
    const match = seasons.find((s) => s.season === maxChallengeSeason);
    if (match) return match;
    return makeDefaultSeason(maxChallengeSeason);
  }
  return seasons[0] ?? makeDefaultSeason(1);
}

function buildPresets(
  items: Array<{ dofus_name?: string | null; dofus_class?: string | null }>,
): CharacterPreset[] {
  const seen = new Set<string>();
  const out: CharacterPreset[] = [];
  for (const item of items) {
    const name = item.dofus_name?.trim();
    const cls = item.dofus_class?.trim() as DofusClassSlug | undefined;
    if (!name || !cls) continue;
    const key = `${name.toLowerCase()}::${cls}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ dofus_name: name, dofus_class: cls });
    if (out.length >= 6) break;
  }
  return out;
}

export async function getUserCharacterPresets(
  profile: Profile | null,
): Promise<CharacterPreset[]> {
  if (!profile) return [];

  if (!isSupabaseConfigured()) {
    const pastParts = DEMO_PARTICIPANTS.filter((p) => p.profile_id === profile.id);
    const pastRuns = DEMO_RUNS.filter((r) => r.profile_id === profile.id);
    return buildPresets([
      ...pastParts,
      ...pastRuns.map((r) => ({
        dofus_name: profile.dofus_name,
        dofus_class: r.dofus_class,
      })),
      { dofus_name: profile.dofus_name, dofus_class: profile.dofus_class },
    ]);
  }

  const supabase = await createServerSupabaseClient();
  const [partRes, runsRes] = await Promise.all([
    supabase
      .from("challenge_participants")
      .select("dofus_name, dofus_class, joined_at")
      .eq("profile_id", profile.id)
      .order("joined_at", { ascending: false })
      .limit(20),
    supabase
      .from("runs")
      .select("dofus_class, created_at")
      .eq("profile_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const partRows =
    (partRes.data as Array<{
      dofus_name: string | null;
      dofus_class: string | null;
    }> | null) ?? [];
  const runRows =
    (runsRes.data as Array<{ dofus_class: string | null }> | null) ?? [];

  return buildPresets([
    ...partRows,
    ...runRows.map((r) => ({
      dofus_name: profile.dofus_name,
      dofus_class: r.dofus_class,
    })),
    { dofus_name: profile.dofus_name, dofus_class: profile.dofus_class },
  ]);
}

function summarizeReactions(
  runId: string,
  allReactions: Array<{ run_id: string; profile_id: string; emoji: ReactionEmoji }>,
  currentProfileId: string | null,
): ReactionSummary[] {
  const counts = new Map<ReactionEmoji, { count: number; reactedByMe: boolean }>();
  for (const r of allReactions) {
    if (r.run_id !== runId) continue;
    const prev = counts.get(r.emoji) ?? { count: 0, reactedByMe: false };
    prev.count += 1;
    if (currentProfileId && r.profile_id === currentProfileId) {
      prev.reactedByMe = true;
    }
    counts.set(r.emoji, prev);
  }
  return Array.from(counts.entries()).map(([emoji, meta]) => ({
    emoji,
    count: meta.count,
    reactedByMe: meta.reactedByMe,
  }));
}

function indexProfiles(profiles: Profile[]): Record<string, Profile> {
  return Object.fromEntries(profiles.map((p) => [p.id, p]));
}

function indexDungeons(dungeons: Dungeon[]): Record<number, Dungeon> {
  return Object.fromEntries(dungeons.map((d) => [d.id, d]));
}

function buildWeekSummaries(
  seasonChallenges: WeeklyChallenge[],
  allRuns: Run[],
  dungeonsById: Record<number, Dungeon>,
  profilesById: Record<string, Profile>,
  regByProfileId: Map<string, SeasonRegistration>,
): SeasonWeekSummary[] {
  return seasonChallenges
    .slice()
    .sort((a, b) => a.week_number - b.week_number)
    .map((ch) => {
      const chRuns = allRuns.filter((r) => r.challenge_id === ch.id);
      const ranked = rankChallengeRuns(chRuns, ch.ranking_mode);
      const winner = ranked[0] ?? null;
      const winnerProfile = winner ? profilesById[winner.profileId] : null;
      const winnerReg = winner ? regByProfileId.get(winner.profileId) : null;
      const winnerName = winner
        ? winnerReg?.dofus_name ||
          winnerProfile?.dofus_name ||
          winnerProfile?.discord_nickname ||
          null
        : null;
      return {
        challenge: ch,
        dungeon: dungeonsById[ch.dungeon_id] ?? null,
        winnerName,
        winnerScore: winner ? getEffectiveScore(winner.bestRun) : null,
        playerCount: ranked.length,
      };
    });
}

async function safeLoadSeasonTables(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
): Promise<{
  seasons: Season[];
  registrations: SeasonRegistration[];
  classChangeRequests: SeasonClassChangeRequest[];
}> {
  const [seasonsRes, regsRes, reqsRes] = await Promise.all([
    supabase
      .from("seasons")
      .select("*")
      .order("season", { ascending: false })
      .then((r) => r, () => ({ data: null, error: true })),
    supabase
      .from("season_registrations")
      .select("*")
      .order("joined_at", { ascending: true })
      .then((r) => r, () => ({ data: null, error: true })),
    supabase
      .from("season_class_change_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .then((r) => r, () => ({ data: null, error: true })),
  ]);

  return {
    seasons: (seasonsRes.data as Season[] | null) ?? [],
    registrations: (regsRes.data as SeasonRegistration[] | null) ?? [],
    classChangeRequests:
      (reqsRes.data as SeasonClassChangeRequest[] | null) ?? [],
  };
}

export async function getArenaData(
  weekId?: string,
  currentProfileId: string | null = null,
): Promise<ArenaData> {
  let isDemoMode = false;
  let challenges: WeeklyChallenge[];
  let profiles: Profile[];
  let dungeons: Dungeon[];
  let allRuns: Run[];
  let seasons: Season[];
  let allRegistrations: SeasonRegistration[];
  let allClassChanges: SeasonClassChangeRequest[];
  let rawPartRows: Array<{
    challenge_id: string;
    profile_id: string;
    dofus_name: string | null;
    dofus_class: string | null;
  }> = [];
  let reactions: Array<{
    run_id: string;
    profile_id: string;
    emoji: ReactionEmoji;
  }> = [];

  if (!isSupabaseConfigured()) {
    isDemoMode = true;
    challenges = [...DEMO_CHALLENGES].sort(
      (a, b) => b.season - a.season || b.week_number - a.week_number,
    );
    profiles = DEMO_PROFILES;
    dungeons = DEMO_DUNGEONS;
    allRuns = DEMO_RUNS;
    seasons = DEMO_SEASONS;
    allRegistrations = DEMO_SEASON_REGISTRATIONS;
    allClassChanges = DEMO_CLASS_CHANGE_REQUESTS;
    rawPartRows = DEMO_PARTICIPANTS;
    reactions = DEMO_REACTIONS;
  } else {
    const supabase = await createServerSupabaseClient();
    const [challengesRes, profilesRes, dungeonsRes, runsRes, seasonTables] =
      await Promise.all([
        supabase
          .from("weekly_challenges")
          .select("*")
          .order("season", { ascending: false })
          .order("week_number", { ascending: false }),
        supabase.from("profiles").select("*"),
        supabase.from("dungeons").select("*"),
        supabase
          .from("runs")
          .select("*")
          .order("created_at", { ascending: false }),
        safeLoadSeasonTables(supabase),
      ]);

    challenges = (challengesRes.data as WeeklyChallenge[] | null) ?? [];
    profiles = (profilesRes.data as Profile[] | null) ?? [];
    dungeons = (dungeonsRes.data as Dungeon[] | null) ?? [];
    allRuns = (runsRes.data as Run[] | null) ?? [];
    seasons = seasonTables.seasons;
    allRegistrations = seasonTables.registrations;
    allClassChanges = seasonTables.classChangeRequests;
  }

  const profilesById = indexProfiles(profiles);
  const dungeonsById = indexDungeons(dungeons);
  const currentSeason = resolveActiveSeason(seasons, challenges);

  // Pick selected challenge: explicit ?week= param, otherwise active week of current season, otherwise latest week of current season
  const currentSeasonChallengesAll = challenges.filter(
    (c) => c.season === currentSeason.season,
  );
  const selectedChallenge =
    (weekId ? challenges.find((c) => c.id === weekId) : null) ??
    currentSeasonChallengesAll.find((c) => c.status === "active") ??
    currentSeasonChallengesAll[0] ??
    challenges.find((c) => c.status === "active") ??
    challenges[0] ??
    null;

  const selectedSeasonNumber =
    selectedChallenge?.season ?? currentSeason.season;
  const selectedSeason =
    seasons.find((s) => s.season === selectedSeasonNumber) ??
    (selectedSeasonNumber === currentSeason.season
      ? currentSeason
      : makeDefaultSeason(selectedSeasonNumber));
  const isViewingArchivedSeason =
    selectedSeason.season !== currentSeason.season &&
    selectedSeason.status === "closed";

  const seasonChallenges = challenges
    .filter((c) => c.season === selectedSeason.season)
    .sort((a, b) => a.week_number - b.week_number);

  // Registrations for selected season
  const selectedSeasonRegs = allRegistrations.filter(
    (r) => r.season === selectedSeason.season,
  );
  const regByProfileId = new Map<string, SeasonRegistration>(
    selectedSeasonRegs.map((r) => [r.profile_id, r]),
  );
  const seasonRegistrations: SeasonRegistrationEntry[] = selectedSeasonRegs
    .map((reg) => {
      const prof = profilesById[reg.profile_id];
      if (!prof) return null;
      return { ...reg, profile: prof };
    })
    .filter((x): x is SeasonRegistrationEntry => x !== null);

  // Current user's registration & catch-up status for the ACTIVE season
  const currentSeasonRegistration = currentProfileId
    ? allRegistrations.find(
        (r) =>
          r.season === currentSeason.season && r.profile_id === currentProfileId,
      ) ?? null
    : null;
  const pendingClassChange = currentProfileId
    ? allClassChanges.find(
        (req) =>
          req.season === currentSeason.season &&
          req.profile_id === currentProfileId &&
          req.status === "pending",
      ) ?? null
    : null;

  const userRuns = currentProfileId
    ? allRuns.filter((r) => r.profile_id === currentProfileId)
    : [];
  const catchupStatus = getSeasonCatchupStatus({
    seasonChallenges: currentSeasonChallengesAll,
    userRuns,
  });

  const streaksByProfileId = computeSeasonStreaks({
    seasonChallenges,
    seasonRuns: allRuns,
  });

  const weekSummaries = buildWeekSummaries(
    seasonChallenges,
    allRuns,
    dungeonsById,
    profilesById,
    regByProfileId,
  );

  const characterPresets = await getUserCharacterPresets(
    currentProfileId ? profilesById[currentProfileId] ?? null : null,
  );

  if (!selectedChallenge) {
    return {
      isDemoMode,
      challenges,
      selectedChallenge: null,
      dungeon: null,
      participants: [],
      participantEntries: [],
      currentParticipant: null,
      characterPresets,
      isJoined: Boolean(currentSeasonRegistration),
      ranked: [],
      profilesById,
      feedRuns: [],
      dungeonsById,
      currentSeason,
      selectedSeason,
      isViewingArchivedSeason,
      seasonChallenges,
      weekSummaries,
      seasonRegistrations,
      currentSeasonRegistration,
      pendingClassChange,
      catchupStatus,
      streaksByProfileId,
    };
  }

  if (isSupabaseConfigured()) {
    const supabase = await createServerSupabaseClient();
    const participantsRes = await supabase
      .from("challenge_participants")
      .select("challenge_id, profile_id, dofus_name, dofus_class")
      .eq("challenge_id", selectedChallenge.id);
    rawPartRows =
      (participantsRes.data as Array<{
        challenge_id: string;
        profile_id: string;
        dofus_name: string | null;
        dofus_class: string | null;
      }> | null) ?? [];

    const challengeRunIds = allRuns
      .filter((r) => r.challenge_id === selectedChallenge.id)
      .map((r) => r.id);
    if (challengeRunIds.length > 0) {
      const reactionsRes = await supabase
        .from("run_reactions")
        .select("run_id, profile_id, emoji")
        .in("run_id", challengeRunIds);
      reactions =
        (reactionsRes.data as Array<{
          run_id: string;
          profile_id: string;
          emoji: ReactionEmoji;
        }> | null) ?? [];
    }
  } else {
    rawPartRows = DEMO_PARTICIPANTS.filter(
      (p) => p.challenge_id === selectedChallenge.id,
    );
  }

  const participantEntries: ChallengeParticipantEntry[] = rawPartRows
    .map((row) => {
      const profile = profilesById[row.profile_id];
      if (!profile) return null;
      const reg = regByProfileId.get(row.profile_id);
      return {
        profile,
        dofus_name: reg?.dofus_name ?? row.dofus_name ?? profile.dofus_name,
        dofus_class:
          reg?.dofus_class ??
          (row.dofus_class as DofusClassSlug | null) ??
          profile.dofus_class,
      };
    })
    .filter((x): x is ChallengeParticipantEntry => x !== null);
  const participants = participantEntries.map((e) => e.profile);
  const currentParticipant = currentProfileId
    ? participantEntries.find((e) => e.profile.id === currentProfileId) ?? null
    : null;

  const challengeRuns = allRuns
    .filter((r) => r.challenge_id === selectedChallenge.id)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  const ranked = rankChallengeRuns(challengeRuns, selectedChallenge.ranking_mode);
  const feedRuns: HydratedRun[] = challengeRuns.map((run) => ({
    ...run,
    profile: profilesById[run.profile_id] ?? null,
    dungeon: dungeonsById[run.dungeon_id] ?? null,
    screenshotUrl: getScreenshotPublicUrl(run.screenshot_path),
    reactions: summarizeReactions(run.id, reactions, currentProfileId),
  }));

  return {
    isDemoMode,
    challenges,
    selectedChallenge,
    dungeon: dungeonsById[selectedChallenge.dungeon_id] ?? null,
    participants,
    participantEntries,
    currentParticipant,
    characterPresets,
    isJoined: Boolean(currentSeasonRegistration),
    ranked,
    profilesById,
    feedRuns,
    dungeonsById,
    currentSeason,
    selectedSeason,
    isViewingArchivedSeason,
    seasonChallenges,
    weekSummaries,
    seasonRegistrations,
    currentSeasonRegistration,
    pendingClassChange,
    catchupStatus,
    streaksByProfileId,
  };
}

export interface DungeonPassportItem {
  dungeon: Dungeon;
  runCount: number;
  crownRun: Run | null;
  crownHolder: Profile | null;
}

export async function getDungeonsPassportData(): Promise<{
  isDemoMode: boolean;
  items: DungeonPassportItem[];
  clearedCount: number;
  totalCount: number;
}> {
  let dungeons: Dungeon[];
  let runs: Run[];
  let profiles: Profile[];
  let isDemoMode = false;

  if (!isSupabaseConfigured()) {
    isDemoMode = true;
    dungeons = DEMO_DUNGEONS;
    runs = DEMO_RUNS;
    profiles = DEMO_PROFILES;
  } else {
    const supabase = await createServerSupabaseClient();
    const [dRes, rRes, pRes] = await Promise.all([
      supabase.from("dungeons").select("*").order("level", { ascending: true }),
      supabase.from("runs").select("*"),
      supabase.from("profiles").select("*"),
    ]);
    dungeons = (dRes.data as Dungeon[] | null) ?? [];
    runs = (rRes.data as Run[] | null) ?? [];
    profiles = (pRes.data as Profile[] | null) ?? [];
  }

  const profilesById = indexProfiles(profiles);
  const runsByDungeon = new Map<number, Run[]>();
  for (const run of runs) {
    const list = runsByDungeon.get(run.dungeon_id) ?? [];
    list.push(run);
    runsByDungeon.set(run.dungeon_id, list);
  }

  const items: DungeonPassportItem[] = dungeons
    .slice()
    .sort((a, b) => a.level - b.level || a.name_fr.localeCompare(b.name_fr))
    .map((dungeon) => {
      const dungeonRuns = runsByDungeon.get(dungeon.id) ?? [];
      const crownRun = findDungeonCrown(dungeonRuns);
      return {
        dungeon,
        runCount: dungeonRuns.length,
        crownRun,
        crownHolder: crownRun ? profilesById[crownRun.profile_id] ?? null : null,
      };
    });

  const clearedCount = items.filter((i) => i.runCount > 0).length;

  return {
    isDemoMode,
    items,
    clearedCount,
    totalCount: items.length,
  };
}

export async function getDungeonDetailData(
  slug: string,
  currentProfileId: string | null = null,
): Promise<{
  isDemoMode: boolean;
  dungeon: Dungeon | null;
  crownRun: HydratedRun | null;
  runs: HydratedRun[];
  activeChallenge: WeeklyChallenge | null;
  catchupForSeason: number | null;
}> {
  let dungeon: Dungeon | null = null;
  let runs: Run[] = [];
  let profiles: Profile[] = [];
  let reactions: Array<{ run_id: string; profile_id: string; emoji: ReactionEmoji }> = [];
  let activeChallenge: WeeklyChallenge | null = null;
  let catchupForSeason: number | null = null;
  let isDemoMode = false;

  if (!isSupabaseConfigured()) {
    isDemoMode = true;
    dungeon = DEMO_DUNGEONS.find((d) => d.slug === slug) ?? null;
    if (dungeon) {
      runs = DEMO_RUNS.filter((r) => r.dungeon_id === dungeon!.id).sort(
        (a, b) => a.duration_seconds - b.duration_seconds,
      );
      profiles = DEMO_PROFILES;
      reactions = DEMO_REACTIONS;
      activeChallenge =
        DEMO_CHALLENGES.find(
          (c) => c.status === "active" && c.dungeon_id === dungeon!.id,
        ) ?? null;
    }
  } else {
    const supabase = await createServerSupabaseClient();
    const { data: dungeonData } = await supabase
      .from("dungeons")
      .select("*")
      .eq("slug", slug)
      .maybeSingle();
    dungeon = (dungeonData as Dungeon | null) ?? null;

    if (dungeon) {
      const [runsRes, profilesRes, activeRes, allChRes, seasonTables] =
        await Promise.all([
          supabase
            .from("runs")
            .select("*")
            .eq("dungeon_id", dungeon.id)
            .order("duration_seconds", { ascending: true }),
          supabase.from("profiles").select("*"),
          supabase
            .from("weekly_challenges")
            .select("*")
            .eq("status", "active")
            .eq("dungeon_id", dungeon.id)
            .maybeSingle(),
          supabase.from("weekly_challenges").select("*"),
          safeLoadSeasonTables(supabase),
        ]);
      runs = (runsRes.data as Run[] | null) ?? [];
      profiles = (profilesRes.data as Profile[] | null) ?? [];
      activeChallenge = (activeRes.data as WeeklyChallenge | null) ?? null;

      if (currentProfileId) {
        const allChallenges = (allChRes.data as WeeklyChallenge[] | null) ?? [];
        const currentSeason = resolveActiveSeason(
          seasonTables.seasons,
          allChallenges,
        );
        const isRegistered = seasonTables.registrations.some(
          (r) =>
            r.season === currentSeason.season &&
            r.profile_id === currentProfileId,
        );
        if (!isRegistered) {
          const userRunsRes = await supabase
            .from("runs")
            .select("id, profile_id, dungeon_id, challenge_id, duration_seconds, turns, score, created_at")
            .eq("profile_id", currentProfileId);
          const catchup = getSeasonCatchupStatus({
            seasonChallenges: allChallenges.filter(
              (c) => c.season === currentSeason.season,
            ),
            userRuns: (userRunsRes.data as Run[] | null) ?? [],
          });
          if (catchup.missingWeeks.some((w) => w.dungeon_id === dungeon!.id)) {
            catchupForSeason = currentSeason.season;
          }
        }
      }

      if (runs.length > 0) {
        const reactRes = await supabase
          .from("run_reactions")
          .select("run_id, profile_id, emoji")
          .in(
            "run_id",
            runs.map((r) => r.id),
          );
        reactions =
          (reactRes.data as Array<{
            run_id: string;
            profile_id: string;
            emoji: ReactionEmoji;
          }> | null) ?? [];
      }
    }
  }

  if (!dungeon) {
    return {
      isDemoMode,
      dungeon: null,
      crownRun: null,
      runs: [],
      activeChallenge: null,
      catchupForSeason: null,
    };
  }

  const profilesById = indexProfiles(profiles);
  const hydratedRuns: HydratedRun[] = runs.map((run) => ({
    ...run,
    profile: profilesById[run.profile_id] ?? null,
    dungeon,
    screenshotUrl: getScreenshotPublicUrl(run.screenshot_path),
    reactions: summarizeReactions(run.id, reactions, currentProfileId),
  }));

  const bestCrown = findDungeonCrown(runs);
  const crownRun = bestCrown
    ? hydratedRuns.find((r) => r.id === bestCrown.id) ?? null
    : null;

  return {
    isDemoMode,
    dungeon,
    crownRun,
    runs: hydratedRuns,
    activeChallenge,
    catchupForSeason,
  };
}

export interface SeasonStandingRow {
  profile: Profile;
  displayName: string;
  displayClass: DofusClassSlug | null;
  points: number;
  livePoints: number;
  wins: number;
  podiums: number;
  crowns: number;
  uniqueDungeons: number;
  streak: SeasonStreakInfo;
}

function buildStandingsForSeason(input: {
  seasonChallenges: WeeklyChallenge[];
  allRuns: Run[];
  profiles: Profile[];
  registrations: SeasonRegistration[];
}): {
  standings: SeasonStandingRow[];
  hasActiveWeekLive: boolean;
  activeWeekNumber: number | null;
} {
  const { seasonChallenges, allRuns, profiles, registrations } = input;
  const profilesById = indexProfiles(profiles);
  const regByProfileId = new Map(registrations.map((r) => [r.profile_id, r]));

  const crownsByProfile = new Map<string, number>();
  const runsByDungeon = new Map<number, Run[]>();
  const uniqueDungeonsByProfile = new Map<string, Set<number>>();

  for (const run of allRuns) {
    const dList = runsByDungeon.get(run.dungeon_id) ?? [];
    dList.push(run);
    runsByDungeon.set(run.dungeon_id, dList);

    const set = uniqueDungeonsByProfile.get(run.profile_id) ?? new Set<number>();
    set.add(run.dungeon_id);
    uniqueDungeonsByProfile.set(run.profile_id, set);
  }

  for (const dRuns of runsByDungeon.values()) {
    const crown = findDungeonCrown(dRuns);
    if (crown) {
      crownsByProfile.set(
        crown.profile_id,
        (crownsByProfile.get(crown.profile_id) ?? 0) + 1,
      );
    }
  }

  const streaksByProfileId = computeSeasonStreaks({
    seasonChallenges,
    seasonRuns: allRuns,
  });

  const stats = new Map<
    string,
    { points: number; livePoints: number; wins: number; podiums: number }
  >();

  let hasActiveWeekLive = false;
  let activeWeekNumber: number | null = null;

  for (const ch of seasonChallenges) {
    const chRuns = allRuns.filter((r) => r.challenge_id === ch.id);
    if (ch.status === "active" && chRuns.length > 0) {
      hasActiveWeekLive = true;
      activeWeekNumber = ch.week_number;
    }
    const ranked = rankChallengeRuns(chRuns, ch.ranking_mode);
    for (const entry of ranked) {
      const score = getEffectiveScore(entry.bestRun);
      const cur = stats.get(entry.profileId) ?? {
        points: 0,
        livePoints: 0,
        wins: 0,
        podiums: 0,
      };
      cur.points += score;
      if (ch.status === "active") {
        cur.livePoints += score;
      }
      if (entry.rank === 1) cur.wins += 1;
      if (entry.rank <= 3) cur.podiums += 1;
      stats.set(entry.profileId, cur);
    }
  }

  const totalWeeks = seasonChallenges.filter(
    (c) => c.status === "closed" || c.status === "active",
  ).length;

  const participantProfileIds = new Set<string>([
    ...stats.keys(),
    ...registrations.map((r) => r.profile_id),
  ]);

  const standings: SeasonStandingRow[] = Array.from(participantProfileIds)
    .map((pid) => {
      const profile = profilesById[pid];
      if (!profile) return null;
      const reg = regByProfileId.get(pid);
      const s = stats.get(pid) ?? {
        points: 0,
        livePoints: 0,
        wins: 0,
        podiums: 0,
      };
      const streak = streaksByProfileId[pid] ?? {
        completedWeeks: 0,
        totalWeeks,
        isPerfectStreak: false,
      };
      return {
        profile,
        displayName: reg?.dofus_name || profile.dofus_name || profile.discord_nickname,
        displayClass: reg?.dofus_class ?? profile.dofus_class,
        points: s.points,
        livePoints: s.livePoints,
        wins: s.wins,
        podiums: s.podiums,
        crowns: crownsByProfile.get(pid) ?? 0,
        uniqueDungeons: uniqueDungeonsByProfile.get(pid)?.size ?? 0,
        streak,
      };
    })
    .filter((x): x is SeasonStandingRow => x !== null)
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.wins - a.wins ||
        b.crowns - a.crowns ||
        b.uniqueDungeons - a.uniqueDungeons,
    );

  return { standings, hasActiveWeekLive, activeWeekNumber };
}

export async function getSeasonLeaderboardData(targetSeason?: number): Promise<{
  isDemoMode: boolean;
  standings: SeasonStandingRow[];
  season: Season;
  hasActiveWeekLive: boolean;
  activeWeekNumber: number | null;
  totalWeeks: number;
}> {
  let profiles: Profile[];
  let runs: Run[];
  let challenges: WeeklyChallenge[];
  let seasons: Season[];
  let registrations: SeasonRegistration[];
  let isDemoMode = false;

  if (!isSupabaseConfigured()) {
    isDemoMode = true;
    profiles = DEMO_PROFILES;
    runs = DEMO_RUNS;
    challenges = DEMO_CHALLENGES;
    seasons = DEMO_SEASONS;
    registrations = DEMO_SEASON_REGISTRATIONS;
  } else {
    const supabase = await createServerSupabaseClient();
    const [pRes, rRes, chRes, seasonTables] = await Promise.all([
      supabase.from("profiles").select("*"),
      supabase.from("runs").select("*"),
      supabase.from("weekly_challenges").select("*"),
      safeLoadSeasonTables(supabase),
    ]);
    profiles = (pRes.data as Profile[] | null) ?? [];
    runs = (rRes.data as Run[] | null) ?? [];
    challenges = (chRes.data as WeeklyChallenge[] | null) ?? [];
    seasons = seasonTables.seasons;
    registrations = seasonTables.registrations;
  }

  const activeSeason = resolveActiveSeason(seasons, challenges);
  const season = targetSeason
    ? seasons.find((s) => s.season === targetSeason) ??
      makeDefaultSeason(targetSeason)
    : activeSeason;

  const seasonChallenges = challenges.filter((c) => c.season === season.season);
  const seasonRegs = registrations.filter((r) => r.season === season.season);
  const { standings, hasActiveWeekLive, activeWeekNumber } =
    buildStandingsForSeason({
      seasonChallenges,
      allRuns: runs,
      profiles,
      registrations: seasonRegs,
    });

  return {
    isDemoMode,
    standings,
    season,
    hasActiveWeekLive,
    activeWeekNumber,
    totalWeeks: seasonChallenges.filter(
      (c) => c.status === "closed" || c.status === "active",
    ).length,
  };
}

export interface ClosedSeasonArchive {
  season: Season;
  standings: SeasonStandingRow[];
  weeks: SeasonWeekSummary[];
}

export async function getHistoryData(): Promise<{
  isDemoMode: boolean;
  closedSeasons: ClosedSeasonArchive[];
}> {
  let profiles: Profile[];
  let dungeons: Dungeon[];
  let runs: Run[];
  let challenges: WeeklyChallenge[];
  let seasons: Season[];
  let registrations: SeasonRegistration[];
  let isDemoMode = false;

  if (!isSupabaseConfigured()) {
    isDemoMode = true;
    profiles = DEMO_PROFILES;
    dungeons = DEMO_DUNGEONS;
    runs = DEMO_RUNS;
    challenges = DEMO_CHALLENGES;
    seasons = DEMO_SEASONS;
    registrations = DEMO_SEASON_REGISTRATIONS;
  } else {
    const supabase = await createServerSupabaseClient();
    const [pRes, dRes, rRes, chRes, seasonTables] = await Promise.all([
      supabase.from("profiles").select("*"),
      supabase.from("dungeons").select("*"),
      supabase.from("runs").select("*"),
      supabase.from("weekly_challenges").select("*"),
      safeLoadSeasonTables(supabase),
    ]);
    profiles = (pRes.data as Profile[] | null) ?? [];
    dungeons = (dRes.data as Dungeon[] | null) ?? [];
    runs = (rRes.data as Run[] | null) ?? [];
    challenges = (chRes.data as WeeklyChallenge[] | null) ?? [];
    seasons = seasonTables.seasons;
    registrations = seasonTables.registrations;
  }

  const profilesById = indexProfiles(profiles);
  const dungeonsById = indexDungeons(dungeons);

  // STRICTLY only closed seasons (never show active season in Historique)
  const closedSeasonRows = seasons
    .filter((s) => s.status === "closed")
    .sort((a, b) => b.season - a.season);

  const closedSeasons: ClosedSeasonArchive[] = closedSeasonRows.map((season) => {
    const seasonChallenges = challenges
      .filter((c) => c.season === season.season)
      .sort((a, b) => a.week_number - b.week_number);
    const seasonRegs = registrations.filter((r) => r.season === season.season);
    const regByProfileId = new Map(seasonRegs.map((r) => [r.profile_id, r]));
    const { standings } = buildStandingsForSeason({
      seasonChallenges,
      allRuns: runs,
      profiles,
      registrations: seasonRegs,
    });
    const weeks = buildWeekSummaries(
      seasonChallenges,
      runs,
      dungeonsById,
      profilesById,
      regByProfileId,
    );
    return { season, standings, weeks };
  });

  return { isDemoMode, closedSeasons };
}

export async function getPlayerProfileData(profileId: string): Promise<{
  isDemoMode: boolean;
  profile: Profile | null;
  badges: Array<{ id: string; badge_key: BadgeKey; earned_at: string }>;
  crowns: Array<{ dungeon: Dungeon; run: Run }>;
  recentRuns: HydratedRun[];
  points: number;
  wins: number;
  uniqueDungeons: number;
}> {
  let profiles: Profile[];
  let dungeons: Dungeon[];
  let runs: Run[];
  let challenges: WeeklyChallenge[];
  let badges: Array<{
    id: string;
    profile_id: string;
    badge_key: BadgeKey;
    earned_at: string;
  }>;
  let isDemoMode = false;

  if (!isSupabaseConfigured()) {
    isDemoMode = true;
    profiles = DEMO_PROFILES;
    dungeons = DEMO_DUNGEONS;
    runs = DEMO_RUNS;
    challenges = DEMO_CHALLENGES;
    badges = DEMO_BADGES;
  } else {
    const supabase = await createServerSupabaseClient();
    const [pRes, dRes, rRes, chRes, bRes] = await Promise.all([
      supabase.from("profiles").select("*"),
      supabase.from("dungeons").select("*"),
      supabase.from("runs").select("*").order("created_at", { ascending: false }),
      supabase.from("weekly_challenges").select("*"),
      supabase
        .from("user_badges")
        .select("*")
        .eq("profile_id", profileId)
        .order("earned_at", { ascending: false }),
    ]);
    profiles = (pRes.data as Profile[] | null) ?? [];
    dungeons = (dRes.data as Dungeon[] | null) ?? [];
    runs = (rRes.data as Run[] | null) ?? [];
    challenges = (chRes.data as WeeklyChallenge[] | null) ?? [];
    badges =
      (bRes.data as Array<{
        id: string;
        profile_id: string;
        badge_key: BadgeKey;
        earned_at: string;
      }> | null) ?? [];
  }

  const profile = profiles.find((p) => p.id === profileId) ?? null;
  if (!profile) {
    return {
      isDemoMode,
      profile: null,
      badges: [],
      crowns: [],
      recentRuns: [],
      points: 0,
      wins: 0,
      uniqueDungeons: 0,
    };
  }

  const dungeonsById = indexDungeons(dungeons);
  const runsByDungeon = new Map<number, Run[]>();
  for (const r of runs) {
    const list = runsByDungeon.get(r.dungeon_id) ?? [];
    list.push(r);
    runsByDungeon.set(r.dungeon_id, list);
  }

  const crowns: Array<{ dungeon: Dungeon; run: Run }> = [];
  for (const [dungeonId, dRuns] of runsByDungeon.entries()) {
    const best = findDungeonCrown(dRuns);
    const d = dungeonsById[dungeonId];
    if (best && best.profile_id === profileId && d) {
      crowns.push({ dungeon: d, run: best });
    }
  }

  const playerRuns = runs
    .filter((r) => r.profile_id === profileId)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  const recentRuns: HydratedRun[] = playerRuns.map((run) => ({
    ...run,
    profile,
    dungeon: dungeonsById[run.dungeon_id] ?? null,
    screenshotUrl: getScreenshotPublicUrl(run.screenshot_path),
    reactions: [],
  }));

  // Compute total points & wins identically to Panthéon (sum of best run score per challenge)
  let points = 0;
  let wins = 0;
  for (const ch of challenges) {
    const chRuns = runs.filter((r) => r.challenge_id === ch.id);
    const ranked = rankChallengeRuns(chRuns, ch.ranking_mode);
    const mine = ranked.find((e) => e.profileId === profileId);
    if (mine) {
      points += getEffectiveScore(mine.bestRun);
      if (mine.rank === 1) wins += 1;
    }
  }

  const uniqueDungeons = new Set(playerRuns.map((r) => r.dungeon_id)).size;

  return {
    isDemoMode,
    profile,
    badges: badges
      .filter((b) => b.profile_id === profileId)
      .map(({ id, badge_key, earned_at }) => ({ id, badge_key, earned_at })),
    crowns,
    recentRuns,
    points,
    wins,
    uniqueDungeons,
  };
}

export interface HydratedClassChangeRequest extends SeasonClassChangeRequest {
  profile: Profile | null;
}

export async function getAdminDashboardData(
  currentProfile: Profile | null = null,
): Promise<{
  isDemoMode: boolean;
  dungeons: Dungeon[];
  challenges: WeeklyChallenge[];
  activeChallenge: WeeklyChallenge | null;
  recentRuns: HydratedRun[];
  recentDungeonIds: number[];
  characterPresets: CharacterPreset[];
  currentSeason: Season;
  pendingClassChangeRequests: HydratedClassChangeRequest[];
}> {
  let dungeons: Dungeon[];
  let challenges: WeeklyChallenge[];
  let runs: Run[];
  let profiles: Profile[];
  let seasons: Season[];
  let classChangeRequests: SeasonClassChangeRequest[];
  let isDemoMode = false;

  if (!isSupabaseConfigured()) {
    isDemoMode = true;
    dungeons = DEMO_DUNGEONS;
    challenges = [...DEMO_CHALLENGES].sort(
      (a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at),
    );
    runs = [...DEMO_RUNS].sort(
      (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
    );
    profiles = DEMO_PROFILES;
    seasons = DEMO_SEASONS;
    classChangeRequests = DEMO_CLASS_CHANGE_REQUESTS;
  } else {
    const supabase = await createServerSupabaseClient();
    const [dRes, cRes, rRes, pRes, seasonTables] = await Promise.all([
      supabase.from("dungeons").select("*").order("level", { ascending: true }),
      supabase
        .from("weekly_challenges")
        .select("*")
        .order("season", { ascending: false })
        .order("week_number", { ascending: false }),
      supabase
        .from("runs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(30),
      supabase.from("profiles").select("*"),
      safeLoadSeasonTables(supabase),
    ]);
    dungeons = (dRes.data as Dungeon[] | null) ?? [];
    challenges = (cRes.data as WeeklyChallenge[] | null) ?? [];
    runs = (rRes.data as Run[] | null) ?? [];
    profiles = (pRes.data as Profile[] | null) ?? [];
    seasons = seasonTables.seasons;
    classChangeRequests = seasonTables.classChangeRequests;
  }

  const profilesById = indexProfiles(profiles);
  const dungeonsById = indexDungeons(dungeons);
  const recentRuns: HydratedRun[] = runs.map((run) => ({
    ...run,
    profile: profilesById[run.profile_id] ?? null,
    dungeon: dungeonsById[run.dungeon_id] ?? null,
    screenshotUrl: getScreenshotPublicUrl(run.screenshot_path),
    reactions: [],
  }));

  const currentSeason = resolveActiveSeason(seasons, challenges);
  const pendingClassChangeRequests: HydratedClassChangeRequest[] =
    classChangeRequests
      .filter((r) => r.status === "pending")
      .map((r) => ({
        ...r,
        profile: profilesById[r.profile_id] ?? null,
      }));

  const characterPresets = await getUserCharacterPresets(currentProfile);

  return {
    isDemoMode,
    dungeons,
    challenges,
    activeChallenge: challenges.find((c) => c.status === "active") ?? null,
    recentRuns,
    recentDungeonIds: challenges.map((c) => c.dungeon_id),
    characterPresets,
    currentSeason,
    pendingClassChangeRequests,
  };
}
