import { createServerClient } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { Profile } from "@/lib/domain/types";
import { DEMO_PROFILES } from "@/lib/data/demo";
import { getPublicSupabaseEnv, isSupabaseConfigured } from "./env";

export async function createServerSupabaseClient() {
  const { url, anonKey } = getPublicSupabaseEnv();
  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component where setting cookies is disallowed;
          // proxy.ts handles session cookie refresh.
        }
      },
    },
  });
}

export interface AuthContext {
  user: User | null;
  profile: Profile | null;
  isDemoMode: boolean;
}

export async function getCurrentAuthContext(): Promise<AuthContext> {
  if (!isSupabaseConfigured()) {
    return {
      user: null,
      profile: DEMO_PROFILES[0],
      isDemoMode: true,
    };
  }

  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { user: null, profile: null, isDemoMode: false };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("*")
      .eq("auth_user_id", user.id)
      .maybeSingle();

    return {
      user,
      profile: (profile as Profile | null) ?? null,
      isDemoMode: false,
    };
  } catch {
    return { user: null, profile: null, isDemoMode: false };
  }
}
