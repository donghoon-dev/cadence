import { createBrowserClient } from "@supabase/ssr";
import { supabaseEnv } from "./env";

/** Browser client used to initiate Google OAuth and sign-out. */
export function createClient() {
  const { url, key, schema } = supabaseEnv();
  return createBrowserClient(url, key, {
    db: { schema },
  });
}
