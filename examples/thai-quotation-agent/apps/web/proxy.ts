import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { LOCALE_COOKIE } from "@/lib/i18n";

export function proxy(request: NextRequest) {
  const routerHost = process.env.VERCEL_URL;
  const forwardedHost = request.headers.get("x-forwarded-host");
  if (process.env.__VERCEL_DEV_RUNNING === "1" && routerHost && forwardedHost !== routerHost) {
    const target = request.nextUrl.clone();
    target.protocol = "http:";
    target.host = routerHost;
    return NextResponse.redirect(target);
  }
  // `?lang=en` or `?lang=th` on any page chooses the language and remembers it in a cookie. The
  // page is then loaded again without it, so the address stays clean and a later refresh (such
  // as the TH/EN toggle's) is not sent back to the old choice.
  const lang = request.nextUrl.searchParams.get(LOCALE_COOKIE);
  if (request.method === "GET" && (lang === "en" || lang === "th")) {
    const target = request.nextUrl.clone();
    target.searchParams.delete(LOCALE_COOKIE);
    const response = NextResponse.redirect(target);
    response.cookies.set(LOCALE_COOKIE, lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
    return response;
  }
  return NextResponse.next();
}
