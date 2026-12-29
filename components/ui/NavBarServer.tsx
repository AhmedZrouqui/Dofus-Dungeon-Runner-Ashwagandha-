import { getServerLocale } from "@/lib/i18n/server";
import { getCurrentAuthContext } from "@/lib/supabase/server";
import { NavBar } from "./NavBar";

export async function NavBarServer() {
  const { profile, isDemoMode } = await getCurrentAuthContext();
  const locale = await getServerLocale(profile?.locale);

  return <NavBar locale={locale} profile={profile} isDemoMode={isDemoMode} />;
}
