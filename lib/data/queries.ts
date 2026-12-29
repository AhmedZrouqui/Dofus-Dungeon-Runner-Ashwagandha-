import { computeWeeklyResults } from "@/lib/domain/points";
import { findDungeonCrown, rankChallengeRuns } from "@/lib/domain/ranking";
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
  WeeklyChallenge,
  WeeklyResultDraft,
} from "@/lib/domain/types";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getScreenshotPublicUrl, isSupabaseConfigured } from "@/lib/supabase/env";
import {
  DEMO_BADGES,
  DEMO_CHALLENGES,
  DEMO_DUNGEONS,
  DEMO_PARTICIPANTS,
  DEMO_PROFILES,
  DEMO_REACTIONS,
  DEMO_RUNS,
  DEMO_WEEKLY_RESULTS,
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
      ...pastRuns.map((r) => ({ dofus_name: profile.dofus_name, dofus_class: r.dofus_class })),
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

export async function getArenaData(
  weekId?: string,
  currentProfileId: string | null = null,
): Promise<ArenaData> {
  if (!isSupabaseConfigured()) {
    const challenges = [...DEMO_CHALLENGES].sort(
      (a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at),
    );
    const selectedChallenge =
      (weekId ? challenges.find((c) => c.id === weekId) : null) ??
      challenges.find((c) => c.status === "active") ??
      challenges[0] ??
      null;
    const profilesById = indexProfiles(DEMO_PROFILES);
    const dungeonsById = indexDungeons(DEMO_DUNGEONS);
    const dungeon = selectedChallenge
      ? dungeonsById[selectedChallenge.dungeon_id] ?? null
      : null;

    const rawParts = selectedChallenge
      ? DEMO_PARTICIPANTS.filter((p) => p.challenge_id === selectedChallenge.id)
      : [];
    const participantEntries: ChallengeParticipantEntry[] = rawParts
      .map((entry) => {
        const profile = profilesById[entry.profile_id];
        if (!profile) return null;
        return {
          profile,
          dofus_name: entry.dofus_name ?? profile.dofus_name,
          dofus_class: entry.dofus_class ?? profile.dofus_class,
        };
      })
      .filter((x): x is ChallengeParticipantEntry => x !== null);
    const participants = participantEntries.map((e) => e.profile);
    const currentParticipant = currentProfileId
      ? participantEntries.find((e) => e.profile.id === currentProfileId) ?? null
      : null;
    const characterPresets = await getUserCharacterPresets(
      currentProfileId ? profilesById[currentProfileId] ?? null : null,
    );

    const challengeRuns = selectedChallenge
      ? DEMO_RUNS.filter((r) => r.challenge_id === selectedChallenge.id).sort(
          (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
        )
      : [];

    const ranked = selectedChallenge
      ? rankChallengeRuns(challengeRuns, selectedChallenge.ranking_mode)
      : [];

    const feedRuns: HydratedRun[] = challengeRuns.map((run) => ({
      ...run,
      profile: profilesById[run.profile_id] ?? null,
      dungeon: dungeonsById[run.dungeon_id] ?? null,
      screenshotUrl: getScreenshotPublicUrl(run.screenshot_path),
      reactions: summarizeReactions(run.id, DEMO_REACTIONS, currentProfileId),
    }));

    return {
      isDemoMode: true,
      challenges,
      selectedChallenge,
      dungeon,
      participants,
      participantEntries,
      currentParticipant,
      characterPresets,
      isJoined: Boolean(currentParticipant),
      ranked,
      profilesById,
      feedRuns,
      dungeonsById,
    };
  }

  const supabase = await createServerSupabaseClient();

  const [challengesRes, profilesRes, dungeonsRes] = await Promise.all([
    supabase
      .from("weekly_challenges")
      .select("*")
      .order("season", { ascending: false })
      .order("week_number", { ascending: false }),
    supabase.from("profiles").select("*"),
    supabase.from("dungeons").select("*"),
  ]);

  const challenges = (challengesRes.data as WeeklyChallenge[] | null) ?? [];
  const profiles = (profilesRes.data as Profile[] | null) ?? [];
  const dungeons = (dungeonsRes.data as Dungeon[] | null) ?? [];
  const profilesById = indexProfiles(profiles);
  const dungeonsById = indexDungeons(dungeons);

  const selectedChallenge =
    (weekId ? challenges.find((c) => c.id === weekId) : null) ??
    challenges.find((c) => c.status === "active") ??
    challenges[0] ??
    null;

  if (!selectedChallenge) {
    return {
      isDemoMode: false,
      challenges,
      selectedChallenge: null,
      dungeon: null,
      participants: [],
      participantEntries: [],
      currentParticipant: null,
      characterPresets: await getUserCharacterPresets(
        currentProfileId ? profilesById[currentProfileId] ?? null : null,
      ),
      isJoined: false,
      ranked: [],
      profilesById,
      feedRuns: [],
      dungeonsById,
    };
  }

  const [participantsRes, runsRes] = await Promise.all([
    supabase
      .from("challenge_participants")
      .select("profile_id, dofus_name, dofus_class")
      .eq("challenge_id", selectedChallenge.id),
    supabase
      .from("runs")
      .select("*")
      .eq("challenge_id", selectedChallenge.id)
      .order("created_at", { ascending: false }),
  ]);

  const rawPartRows =
    (participantsRes.data as Array<{
      profile_id: string;
      dofus_name: string | null;
      dofus_class: string | null;
    }> | null) ?? [];

  const participantEntries: ChallengeParticipantEntry[] = rawPartRows
    .map((row) => {
      const profile = profilesById[row.profile_id];
      if (!profile) return null;
      return {
        profile,
        dofus_name: row.dofus_name ?? profile.dofus_name,
        dofus_class:
          (row.dofus_class as DofusClassSlug | null) ?? profile.dofus_class,
      };
    })
    .filter((x): x is ChallengeParticipantEntry => x !== null);
  const participants = participantEntries.map((e) => e.profile);
  const currentParticipant = currentProfileId
    ? participantEntries.find((e) => e.profile.id === currentProfileId) ?? null
    : null;
  const characterPresets = await getUserCharacterPresets(
    currentProfileId ? profilesById[currentProfileId] ?? null : null,
  );

  const runs = (runsRes.data as Run[] | null) ?? [];
  const runIds = runs.map((r) => r.id);

  let reactions: Array<{
    run_id: string;
    profile_id: string;
    emoji: ReactionEmoji;
  }> = [];
  if (runIds.length > 0) {
    const reactionsRes = await supabase
      .from("run_reactions")
      .select("run_id, profile_id, emoji")
      .in("run_id", runIds);
    reactions =
      (reactionsRes.data as Array<{
        run_id: string;
        profile_id: string;
        emoji: ReactionEmoji;
      }> | null) ?? [];
  }

  const ranked = rankChallengeRuns(runs, selectedChallenge.ranking_mode);
  const feedRuns: HydratedRun[] = runs.map((run) => ({
    ...run,
    profile: profilesById[run.profile_id] ?? null,
    dungeon: dungeonsById[run.dungeon_id] ?? null,
    screenshotUrl: getScreenshotPublicUrl(run.screenshot_path),
    reactions: summarizeReactions(run.id, reactions, currentProfileId),
  }));

  return {
    isDemoMode: false,
    challenges,
    selectedChallenge,
    dungeon: dungeonsById[selectedChallenge.dungeon_id] ?? null,
    participants,
    participantEntries,
    currentParticipant,
    characterPresets,
    isJoined: Boolean(currentParticipant),
    ranked,
    profilesById,
    feedRuns,
    dungeonsById,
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
}> {
  let dungeon: Dungeon | null = null;
  let runs: Run[] = [];
  let profiles: Profile[] = [];
  let reactions: Array<{ run_id: string; profile_id: string; emoji: ReactionEmoji }> = [];
  let activeChallenge: WeeklyChallenge | null = null;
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
      const [runsRes, profilesRes, activeRes] = await Promise.all([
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
      ]);
      runs = (runsRes.data as Run[] | null) ?? [];
      profiles = (profilesRes.data as Profile[] | null) ?? [];
      activeChallenge = (activeRes.data as WeeklyChallenge | null) ?? null;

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
    return { isDemoMode, dungeon: null, crownRun: null, runs: [], activeChallenge: null };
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
  };
}

export interface SeasonStandingRow {
  profile: Profile;
  points: number;
  livePoints: number;
  wins: number;
  podiums: number;
  crowns: number;
  uniqueDungeons: number;
}

export async function getSeasonLeaderboardData(): Promise<{
  isDemoMode: boolean;
  standings: SeasonStandingRow[];
  season: number;
  hasActiveWeekLive: boolean;
  activeWeekNumber: number | null;
}> {
  let profiles: Profile[];
  let results: WeeklyResultDraft[];
  let runs: Run[];
  let challenges: WeeklyChallenge[];
  let isDemoMode = false;

  if (!isSupabaseConfigured()) {
    isDemoMode = true;
    profiles = DEMO_PROFILES;
    results = DEMO_WEEKLY_RESULTS;
    runs = DEMO_RUNS;
    challenges = DEMO_CHALLENGES;
  } else {
    const supabase = await createServerSupabaseClient();
    const [pRes, wrRes, rRes, chRes] = await Promise.all([
      supabase.from("profiles").select("*"),
      supabase.from("weekly_results").select("*"),
      supabase.from("runs").select("*"),
      supabase.from("weekly_challenges").select("*"),
    ]);
    profiles = (pRes.data as Profile[] | null) ?? [];
    results = (wrRes.data as WeeklyResultDraft[] | null) ?? [];
    runs = (rRes.data as Run[] | null) ?? [];
    challenges = (chRes.data as WeeklyChallenge[] | null) ?? [];
  }

  // Merge finalized weekly_results with live provisional results from active challenge(s)
  const finalizedChallengeIds = new Set(results.map((r) => r.challenge_id));
  const activeChallenge =
    challenges.find(
      (c) => c.status === "active" && !finalizedChallengeIds.has(c.id),
    ) ?? null;

  let liveResults: WeeklyResultDraft[] = [];
  if (activeChallenge) {
    const activeRuns = runs.filter((r) => r.challenge_id === activeChallenge.id);
    const priorDungeonRuns = runs.filter(
      (r) =>
        r.dungeon_id === activeChallenge.dungeon_id &&
        r.challenge_id !== activeChallenge.id,
    );
    liveResults = computeWeeklyResults({
      challengeId: activeChallenge.id,
      rankingMode: activeChallenge.ranking_mode,
      challengeRuns: activeRuns,
      priorDungeonRuns,
    });
  }

  const crownsByProfile = new Map<string, number>();
  const runsByDungeon = new Map<number, Run[]>();
  const uniqueDungeonsByProfile = new Map<string, Set<number>>();

  for (const run of runs) {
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

  const stats = new Map<
    string,
    { points: number; livePoints: number; wins: number; podiums: number }
  >();
  for (const row of results) {
    const cur = stats.get(row.profile_id) ?? {
      points: 0,
      livePoints: 0,
      wins: 0,
      podiums: 0,
    };
    cur.points += row.points;
    if (row.rank === 1) cur.wins += 1;
    if (row.rank <= 3) cur.podiums += 1;
    stats.set(row.profile_id, cur);
  }
  for (const row of liveResults) {
    const cur = stats.get(row.profile_id) ?? {
      points: 0,
      livePoints: 0,
      wins: 0,
      podiums: 0,
    };
    cur.points += row.points;
    cur.livePoints += row.points;
    if (row.rank === 1) cur.wins += 1;
    if (row.rank <= 3) cur.podiums += 1;
    stats.set(row.profile_id, cur);
  }

  const standings: SeasonStandingRow[] = profiles
    .map((profile) => {
      const s = stats.get(profile.id) ?? {
        points: 0,
        livePoints: 0,
        wins: 0,
        podiums: 0,
      };
      return {
        profile,
        points: s.points,
        livePoints: s.livePoints,
        wins: s.wins,
        podiums: s.podiums,
        crowns: crownsByProfile.get(profile.id) ?? 0,
        uniqueDungeons: uniqueDungeonsByProfile.get(profile.id)?.size ?? 0,
      };
    })
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.crowns - a.crowns ||
        b.wins - a.wins ||
        b.uniqueDungeons - a.uniqueDungeons,
    );

  return {
    isDemoMode,
    standings,
    season: activeChallenge?.season ?? 1,
    hasActiveWeekLive: liveResults.length > 0,
    activeWeekNumber: activeChallenge?.week_number ?? null,
  };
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
  let results: WeeklyResultDraft[];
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
    results = DEMO_WEEKLY_RESULTS;
    badges = DEMO_BADGES;
  } else {
    const supabase = await createServerSupabaseClient();
    const [pRes, dRes, rRes, wrRes, bRes] = await Promise.all([
      supabase.from("profiles").select("*"),
      supabase.from("dungeons").select("*"),
      supabase.from("runs").select("*").order("created_at", { ascending: false }),
      supabase.from("weekly_results").select("*").eq("profile_id", profileId),
      supabase
        .from("user_badges")
        .select("*")
        .eq("profile_id", profileId)
        .order("earned_at", { ascending: false }),
    ]);
    profiles = (pRes.data as Profile[] | null) ?? [];
    dungeons = (dRes.data as Dungeon[] | null) ?? [];
    runs = (rRes.data as Run[] | null) ?? [];
    results = (wrRes.data as WeeklyResultDraft[] | null) ?? [];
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

  const playerResults = results.filter((r) => r.profile_id === profileId);
  let livePoints = 0;
  let liveWin = 0;
  const activeChallenge = !isSupabaseConfigured()
    ? DEMO_CHALLENGES.find((c) => c.status === "active") ?? null
    : (
        await (await createServerSupabaseClient())
          .from("weekly_challenges")
          .select("*")
          .eq("status", "active")
          .maybeSingle()
      ).data as WeeklyChallenge | null;

  if (
    activeChallenge &&
    !playerResults.some((r) => r.challenge_id === activeChallenge.id)
  ) {
    const activeRuns = runs.filter((r) => r.challenge_id === activeChallenge.id);
    const priorDungeonRuns = runs.filter(
      (r) =>
        r.dungeon_id === activeChallenge.dungeon_id &&
        r.challenge_id !== activeChallenge.id,
    );
    const liveDrafts = computeWeeklyResults({
      challengeId: activeChallenge.id,
      rankingMode: activeChallenge.ranking_mode,
      challengeRuns: activeRuns,
      priorDungeonRuns,
    });
    const mine = liveDrafts.find((d) => d.profile_id === profileId);
    if (mine) {
      livePoints = mine.points;
      if (mine.rank === 1) liveWin = 1;
    }
  }

  const points = playerResults.reduce((acc, r) => acc + r.points, 0) + livePoints;
  const wins = playerResults.filter((r) => r.rank === 1).length + liveWin;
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
}> {
  let dungeons: Dungeon[];
  let challenges: WeeklyChallenge[];
  let runs: Run[];
  let profiles: Profile[];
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
  } else {
    const supabase = await createServerSupabaseClient();
    const [dRes, cRes, rRes, pRes] = await Promise.all([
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
    ]);
    dungeons = (dRes.data as Dungeon[] | null) ?? [];
    challenges = (cRes.data as WeeklyChallenge[] | null) ?? [];
    runs = (rRes.data as Run[] | null) ?? [];
    profiles = (pRes.data as Profile[] | null) ?? [];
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

  const characterPresets = await getUserCharacterPresets(currentProfile);

  return {
    isDemoMode,
    dungeons,
    challenges,
    activeChallenge: challenges.find((c) => c.status === "active") ?? null,
    recentRuns,
    recentDungeonIds: challenges.map((c) => c.dungeon_id),
    characterPresets,
  };
}
