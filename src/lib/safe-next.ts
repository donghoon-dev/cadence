const KNOWN_APP_PREFIXES = [
  "/today",
  "/program",
  "/history",
  "/privacy",
  "/changelog",
] as const;

export function isKnownAppPath(pathname: string): boolean {
  return KNOWN_APP_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Prevents both open-redirect abuse and post-login 404s when an unknown path
 * (e.g. `/closet` pasted from a sibling app tab) was in the URL before sign-in.
 */
export function safeNext(
  raw: string | null | undefined,
  fallback = "/today",
): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\")
  ) {
    return fallback;
  }

  const [pathname] = trimmed.split(/[?#]/, 1);
  if (!pathname || !isKnownAppPath(pathname)) {
    return fallback;
  }

  return trimmed;
}
