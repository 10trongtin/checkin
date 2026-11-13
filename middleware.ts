import { NextRequest, NextResponse } from "next/server";
import { buildEmbedFrameAncestorsHeader } from "@/lib/security/embed-csp";

const ACCESS_TOKEN_COOKIE = "picity_sb_access_token";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Enforce dynamic HTTP CSP frame-ancestors on /e/[slug]/embed (§26.3)
  const embedMatch = pathname.match(/^\/e\/([^/]+)\/embed\/?$/);
  if (embedMatch) {
    const eventSlug = decodeURIComponent(embedMatch[1]);
    let cspValue = "frame-ancestors 'none';";

    try {
      const policyUrl = new URL(
        `/api/public/events/${encodeURIComponent(eventSlug)}`,
        request.url
      );
      const res = await fetch(policyUrl, {
        headers: { "x-embed-policy": "1" },
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as {
          embedConfig?: { enabled?: boolean; allowedOrigins?: unknown };
        };
        cspValue = buildEmbedFrameAncestorsHeader(data?.embedConfig);
      }
    } catch {
      // Fail closed to frame-ancestors 'none'
    }

    const response = NextResponse.next();
    response.headers.set("Content-Security-Policy", cspValue);
    response.headers.set("X-Content-Type-Options", "nosniff");
    return response;
  }

  const isProtectedPage =
    pathname.startsWith("/admin") || pathname.startsWith("/checkin");

  if (!isProtectedPage) {
    return NextResponse.next();
  }

  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/checkin/:path*", "/e/:eventSlug/embed"],
};
