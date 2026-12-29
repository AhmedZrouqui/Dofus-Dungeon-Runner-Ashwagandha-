import type { DofusClassSlug, Locale } from "@/lib/domain/types";

export interface DofusClassInfo {
  slug: DofusClassSlug;
  breedId: number;
  nameFr: string;
  nameEn: string;
  short: string;
  color: string;
  imageUrl: string;
}

function makeClass(
  slug: DofusClassSlug,
  breedId: number,
  nameFr: string,
  nameEn: string,
  short: string,
  color: string,
): DofusClassInfo {
  return {
    slug,
    breedId,
    nameFr,
    nameEn,
    short,
    color,
    imageUrl: `https://api.dofusdb.fr/img/breeds/symbol_${breedId}.png`,
  };
}

export const DOFUS_CLASSES: DofusClassInfo[] = [
  makeClass("iop", 8, "Iop", "Iop", "IOP", "#E0523A"),
  makeClass("cra", 9, "Crâ", "Cra", "CRÂ", "#52B75B"),
  makeClass("eniripsa", 7, "Eniripsa", "Eniripsa", "ENI", "#F078B6"),
  makeClass("feca", 1, "Féca", "Feca", "FÉC", "#60A5FA"),
  makeClass("osamodas", 2, "Osamodas", "Osamodas", "OSA", "#38BDF8"),
  makeClass("enutrof", 3, "Enutrof", "Enutrof", "ENU", "#F5B942"),
  makeClass("sram", 4, "Sram", "Sram", "SRM", "#94A3B8"),
  makeClass("xelor", 5, "Xélor", "Xelor", "XÉL", "#818CF8"),
  makeClass("ecaflip", 6, "Ecaflip", "Ecaflip", "ECA", "#FB923C"),
  makeClass("sadida", 10, "Sadida", "Sadida", "SAD", "#2ED573"),
  makeClass("sacrier", 11, "Sacrieur", "Sacrier", "SAC", "#FF5C5C"),
  makeClass("pandawa", 12, "Pandawa", "Pandawa", "PAN", "#FBBF24"),
  makeClass("rogue", 13, "Roublard", "Rogue", "ROU", "#C084FC"),
  makeClass("masqueraider", 14, "Zobal", "Masqueraider", "ZOB", "#F43F5E"),
  makeClass("foggernaut", 15, "Steamer", "Foggernaut", "STM", "#2DD4BF"),
  makeClass("eliotrope", 16, "Eliotrope", "Eliotrope", "ELI", "#22D3EE"),
  makeClass("huppermage", 17, "Huppermage", "Huppermage", "HUP", "#A78BFA"),
  makeClass("ouginak", 18, "Ouginak", "Ouginak", "OUG", "#D97706"),
  makeClass("forgelance", 20, "Forgelance", "Forgelance", "FRG", "#34D399"),
  makeClass("bellaphone", 21, "Bellaphone", "Bellaphone", "BEL", "#EC4899"),
];

const CLASS_BY_SLUG = new Map<string, DofusClassInfo>(
  DOFUS_CLASSES.map((c) => [c.slug, c]),
);

export function getDofusClass(
  slug: string | null | undefined,
): DofusClassInfo | null {
  if (!slug) return null;
  return CLASS_BY_SLUG.get(slug) ?? null;
}

export function getDofusClassName(
  slug: string | null | undefined,
  locale: Locale,
): string {
  const info = getDofusClass(slug);
  if (!info) return locale === "fr" ? "Inconnue" : "Unknown";
  return locale === "fr" ? info.nameFr : info.nameEn;
}
