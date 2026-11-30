import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { supabaseEnv } from "./env";

export async function createClient() {
  await connection();
  const cookieStore = await cookies();
  const { url, key, schema } = supabaseEnv();
  return createServerClient(url, key, {
    db: { schema },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(toSet) {
        try {
          toSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Server Component context; proxy refreshes session cookies.
        }
      },
    },
  });
}
