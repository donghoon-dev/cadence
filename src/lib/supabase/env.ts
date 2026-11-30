/** Public Supabase values (ADR 0003 & ADR 0004: publishable key + `cadence` Postgres schema). */
export const CADENCE_DB_SCHEMA = "cadence" as const;

export function hasSupabaseEnv(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return Boolean(
    url &&
      key &&
      !url.includes("<project-ref>") &&
      !key.endsWith("..."),
  );
}

export function supabaseEnv(): {
  url: string;
  key: string;
  schema: typeof CADENCE_DB_SCHEMA;
} {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY are not set.",
    );
  }
  return { url, key, schema: CADENCE_DB_SCHEMA };
}
