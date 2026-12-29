import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

interface SeedDungeon {
  id: number;
  slug: string;
  name_fr: string;
  name_en: string;
  boss_name_fr: string;
  boss_name_en: string;
  area_fr: string;
  area_en: string;
  level: number;
  boss_image_url: string;
}

interface DofusDbPage<T> {
  total?: number;
  limit?: number;
  skip?: number;
  data?: T[];
}

interface DofusDbDungeon {
  id: number;
  name?: { fr?: string; en?: string };
  optimalPlayerLevel?: number;
  subarea?: number;
  bosses?: number[];
  monsters?: number[];
}

interface DofusDbMonster {
  id: number;
  name?: { fr?: string; en?: string };
  isBoss?: boolean;
  img?: string;
}

interface DofusDbSubarea {
  id: number;
  areaId?: number;
  name?: { fr?: string; en?: string };
}

interface DofusDbArea {
  id: number;
  name?: { fr?: string; en?: string };
}

function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function fetchAllDofusDbPages<T>(baseUrl: string): Promise<T[]> {
  const results: T[] = [];
  const pageSize = 50;
  let skip = 0;

  while (true) {
    const sep = baseUrl.includes("?") ? "&" : "?";
    const url = `${baseUrl}${sep}$limit=${pageSize}&$skip=${skip}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "AshwagandhaDungeonRunner/1.0" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      throw new Error(`DofusDB request failed (${res.status}): ${url}`);
    }

    const page = (await res.json()) as DofusDbPage<T>;
    const rows = page.data ?? [];
    if (rows.length === 0) break;

    results.push(...rows);
    skip += rows.length;

    if (typeof page.total === "number" && skip >= page.total) break;
  }

  return results;
}

async function fetchDofusDbDungeons(): Promise<SeedDungeon[]> {
  const [rawDungeons, rawBosses, rawSubareas, rawAreas] = await Promise.all([
    fetchAllDofusDbPages<DofusDbDungeon>("https://api.dofusdb.fr/dungeons"),
    fetchAllDofusDbPages<DofusDbMonster>(
      "https://api.dofusdb.fr/monsters?isBoss=true",
    ),
    fetchAllDofusDbPages<DofusDbSubarea>("https://api.dofusdb.fr/subareas"),
    fetchAllDofusDbPages<DofusDbArea>("https://api.dofusdb.fr/areas"),
  ]);

  if (rawDungeons.length === 0) {
    throw new Error("DofusDB /dungeons returned empty data");
  }

  const bossesById = new Map(rawBosses.map((b) => [b.id, b]));
  const subareasById = new Map(rawSubareas.map((s) => [s.id, s]));
  const areasById = new Map(rawAreas.map((a) => [a.id, a]));

  const usedSlugs = new Set<string>();
  const results: SeedDungeon[] = [];

  for (const d of rawDungeons) {
    const nameFr = d.name?.fr?.trim();
    const nameEn = d.name?.en?.trim() || nameFr;
    if (!nameFr || !nameEn) continue;

    // Skip temporary event Expedition duplicates
    if (nameFr.startsWith("Expédition")) continue;

    const bossIdFromList = d.bosses?.[0];
    const bossMonster =
      (bossIdFromList ? bossesById.get(bossIdFromList) : undefined) ??
      (d.monsters ?? [])
        .map((mid) => bossesById.get(mid))
        .find((m): m is DofusDbMonster => Boolean(m));

    if (!bossMonster || !bossMonster.img) continue;

    const subarea = d.subarea ? subareasById.get(d.subarea) : undefined;
    const area = subarea?.areaId ? areasById.get(subarea.areaId) : undefined;

    const areaFr =
      area?.name?.fr?.trim() ||
      subarea?.name?.fr?.trim() ||
      "Monde des Douze";
    const areaEn =
      area?.name?.en?.trim() ||
      subarea?.name?.en?.trim() ||
      areaFr;

    const level = Math.max(1, d.optimalPlayerLevel ?? 1);

    let slug = slugify(nameFr) || `donjon-${d.id}`;
    if (usedSlugs.has(slug)) {
      slug = `${slug}-${d.id}`;
    }
    usedSlugs.add(slug);

    results.push({
      id: d.id,
      slug,
      name_fr: nameFr,
      name_en: nameEn,
      boss_name_fr: bossMonster.name?.fr?.trim() || nameFr,
      boss_name_en: bossMonster.name?.en?.trim() || nameEn,
      area_fr: areaFr,
      area_en: areaEn,
      level,
      boss_image_url: bossMonster.img,
    });
  }

  results.sort(
    (a, b) => a.level - b.level || a.name_fr.localeCompare(b.name_fr, "fr"),
  );

  if (results.length < 100) {
    throw new Error(
      `DofusDB returned only ${results.length} real dungeons with images; expected >= 100`,
    );
  }

  return results;
}

function snapshotPath(): string {
  return path.join(process.cwd(), "data", "dungeons-seed.json");
}

function loadFallbackSnapshot(): SeedDungeon[] {
  const raw = fs.readFileSync(snapshotPath(), "utf8");
  return JSON.parse(raw) as SeedDungeon[];
}

function saveSnapshot(dungeons: SeedDungeon[]): void {
  fs.writeFileSync(snapshotPath(), `${JSON.stringify(dungeons, null, 2)}\n`, "utf8");
  console.log(`Updated fallback snapshot at ${snapshotPath()} (${dungeons.length} dungeons).`);
}

async function main() {
  const writeSnapshot = process.argv.includes("--write-snapshot");
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!writeSnapshot && (!supabaseUrl || !serviceRoleKey)) {
    console.error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.",
    );
    process.exit(1);
  }

  let dungeons: SeedDungeon[];
  let fetchedLive = false;
  try {
    console.log("Fetching full Dofus 3 dungeon catalog from api.dofusdb.fr (paginated)...");
    dungeons = await fetchDofusDbDungeons();
    fetchedLive = true;
    const missingImages = dungeons.filter((d) => !d.boss_image_url).length;
    console.log(
      `Fetched ${dungeons.length} real Dofus 3 dungeons (${missingImages} missing images).`,
    );
  } catch (err) {
    console.warn("DofusDB fetch failed, falling back to data/dungeons-seed.json:", err);
    dungeons = loadFallbackSnapshot();
    console.log(`Loaded ${dungeons.length} dungeons from fallback snapshot.`);
  }

  if (writeSnapshot && fetchedLive) {
    saveSnapshot(dungeons);
  }

  if (!supabaseUrl || !serviceRoleKey) {
    console.log("Skipping Supabase upsert (env vars not set).");
    return;
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  const chunkSize = 100;
  for (let i = 0; i < dungeons.length; i += chunkSize) {
    const chunk = dungeons.slice(i, i + chunkSize);
    const { error } = await supabase
      .from("dungeons")
      .upsert(chunk, { onConflict: "id" });
    if (error) {
      throw new Error(`Failed upserting dungeons chunk ${i}: ${error.message}`);
    }
  }

  // Clean up any stale unreferenced rows from the earlier partial seed
  const { error: cleanupNullErr } = await supabase
    .from("dungeons")
    .delete()
    .is("boss_image_url", null);
  if (cleanupNullErr) {
    console.warn("Skipped cleaning null-image dungeon rows (likely referenced):", cleanupNullErr.message);
  }

  const { error: cleanupExpErr } = await supabase
    .from("dungeons")
    .delete()
    .like("name_fr", "Expédition%");
  if (cleanupExpErr) {
    console.warn("Skipped cleaning Expédition dungeon rows (likely referenced):", cleanupExpErr.message);
  }

  console.log(`Seeded ${dungeons.length} Dofus 3 dungeons into Supabase successfully!`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
