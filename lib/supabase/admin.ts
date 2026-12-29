import { createClient } from "@supabase/supabase-js";
import { getServiceRoleEnv } from "./env";

export function createAdminSupabaseClient() {
  const { url, serviceRoleKey } = getServiceRoleEnv();
  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
