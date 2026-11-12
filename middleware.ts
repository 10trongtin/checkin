import { NextRequest, NextResponse } from "next/server";

const ACCESS_TOKEN_COOKIE = "picity_sb_access_token";

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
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
  matcher: ["/admin/:path*", "/checkin/:path*"],
};
