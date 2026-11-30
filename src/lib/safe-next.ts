/** Prevents open-redirect abuse on post-login `next` query params. */
export function safeNext(raw: string | null | undefined, fallback = "/today"): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }
  return trimmed;
}
