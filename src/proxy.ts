import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sw\\.js|offline\\.html|icons/|manifest.webmanifest|apple-icon.png|icon.svg|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)",
  ],
};
