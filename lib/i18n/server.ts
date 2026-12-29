import { cookies } from "next/headers";
import type { Locale } from "@/lib/domain/types";
import { DEFAULT_LOCALE, normalizeLocale } from "./dictionaries";

export const LOCALE_COOKIE_NAME = "dofus_locale";

export async function getServerLocale(
  profileLocale?: string | null,
): Promise<Locale> {
  try {
    const cookieStore = await cookies();
    const fromCookie = cookieStore.get(LOCALE_COOKIE_NAME)?.value;
    if (fromCookie === "en" || fromCookie === "fr") {
      return fromCookie;
    }
  } catch {
    // Fallback to profileLocale or default French when cookies() is unavailable
  }

  if (profileLocale === "en" || profileLocale === "fr") {
    return normalizeLocale(profileLocale);
  }

  return DEFAULT_LOCALE;
}
