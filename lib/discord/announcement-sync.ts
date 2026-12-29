import { getDofusClassName } from "@/lib/data/classes";
import type { Dungeon, Profile, WeeklyChallenge } from "@/lib/domain/types";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  type AnnouncementParticipant,
  updateChallengeAnnouncementWebhook,
} from "./webhooks";

export async function syncChallengeAnnouncement(
  challengeId: string,
  latestJoiner?: AnnouncementParticipant,
): Promise<void> {
  try {
    const supabase = createAdminSupabaseClient();
    const { data: challengeData } = await supabase
      .from("weekly_challenges")
      .select("*")
      .eq("id", challengeId)
      .maybeSingle();

    if (!challengeData) return;
    const challenge = challengeData as WeeklyChallenge;

    const [dungeonRes, participantsRes, profilesRes] = await Promise.all([
      supabase
        .from("dungeons")
        .select("*")
        .eq("id", challenge.dungeon_id)
        .maybeSingle(),
      supabase
        .from("challenge_participants")
        .select("profile_id, dofus_name, dofus_class, joined_at")
        .eq("challenge_id", challenge.id)
        .order("joined_at", { ascending: true }),
      supabase.from("profiles").select("*"),
    ]);

    if (!dungeonRes.data) return;

    const profiles = (profilesRes.data as Profile[] | null) ?? [];
    const profilesById = Object.fromEntries(profiles.map((p) => [p.id, p]));
    const rows =
      (participantsRes.data as Array<{
        profile_id: string;
        dofus_name: string | null;
        dofus_class: string | null;
      }> | null) ?? [];

    const participants: AnnouncementParticipant[] = rows.map((row) => {
      const p = profilesById[row.profile_id];
      const name =
        row.dofus_name || p?.dofus_name || p?.discord_nickname || "Aventurier";
      const classNameFr = getDofusClassName(
        row.dofus_class ?? p?.dofus_class,
        "fr",
      );
      return { name, classNameFr };
    });

    await updateChallengeAnnouncementWebhook({
      challenge,
      dungeon: dungeonRes.data as Dungeon,
      participants,
      latestJoiner,
    });
  } catch (err) {
    console.warn("Failed syncing Discord challenge announcement:", err);
  }
}
