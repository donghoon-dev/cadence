import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isKnownAppPath } from "@/lib/safe-next";
import { hasSupabaseEnv, supabaseEnv } from "./env";

const PUBLIC_PATHS = ["/sign-in", "/auth", "/privacy", "/changelog"];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

export async function updateSession(request: NextRequest) {
  if (!hasSupabaseEnv()) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });
  const { url, key } = supabaseEnv();

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(toSet, headers) {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
        Object.entries(headers ?? {}).forEach(([k, v]) =>
          response.headers.set(k, v),
        );
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const { pathname, search } = request.nextUrl;

  if (!signedIn && !isPublicPath(pathname)) {
    const target = request.nextUrl.clone();
    target.pathname = "/sign-in";
    target.search = "";
    if (pathname !== "/today" && isKnownAppPath(pathname)) {
      target.searchParams.set("next", pathname + search);
    }
    return redirectWithCookies(target, response);
  }

  if (signedIn && pathname === "/sign-in") {
    const target = request.nextUrl.clone();
    target.pathname = "/today";
    target.search = "";
    return redirectWithCookies(target, response);
  }

  return response;
}

function redirectWithCookies(target: URL, from: NextResponse) {
  const res = NextResponse.redirect(target);
  from.cookies.getAll().forEach((c) => res.cookies.set(c));
  return res;
}
