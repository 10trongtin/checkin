import { NextRequest, NextResponse } from "next/server";
import { buildEmbedFrameAncestorsHeader } from "@/lib/security/embed-csp";
import {
  isSaasEnabled,
  isAdminHost,
  isSalesHost,
  normalizeHost,
  getPrimaryAdminBaseUrl,
  getAppPathBaseUrl,
} from "@/lib/saas/config";
import { isBillingEnabled } from "@/lib/billing/config";

const ACCESS_TOKEN_COOKIE = "picity_sb_access_token";
const REFRESH_TOKEN_COOKIE = "picity_sb_refresh_token";

function isJwtExpiredOrNearExpiry(token: string, leewaySeconds = 30): boolean {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return true;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded)) as { exp?: number };
    if (typeof payload.exp !== "number") return false;
    return payload.exp * 1000 <= Date.now() + leewaySeconds * 1000;
  } catch {
    return true;
  }
}

const recentRefreshedTokens = new Map<
  string,
  { value: { accessToken: string; refreshToken: string; expiresIn: number }; expiresAt: number }
>();
const inflightRefreshByToken = new Map<
  string,
  Promise<{ accessToken: string; refreshToken: string; expiresIn: number } | null>
>();

async function refreshSupabaseTokensEdge(
  refreshToken: string
): Promise<{ accessToken: string; refreshToken: string; expiresIn: number } | null> {
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey || !refreshToken) return null;

  const cached = recentRefreshedTokens.get(refreshToken);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }
  const existing = inflightRefreshByToken.get(refreshToken);
  if (existing) {
    return existing;
  }

  const reqPromise = (async () => {
    try {
      const res = await fetch(`${url.replace(/\/+$/, "")}/auth/v1/token?grant_type=refresh_token`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: anonKey,
        },
        body: JSON.stringify({ refresh_token: refreshToken }),
        cache: "no-store",
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
      };
      if (!data.access_token || !data.refresh_token) return null;
      const result = {
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        expiresIn: typeof data.expires_in === "number" ? data.expires_in : 3600,
      };
      recentRefreshedTokens.set(refreshToken, {
        value: result,
        expiresAt: Date.now() + 8_000,
      });
      if (recentRefreshedTokens.size > 50) {
        const now = Date.now();
        for (const [k, v] of recentRefreshedTokens.entries()) {
          if (v.expiresAt <= now) recentRefreshedTokens.delete(k);
        }
      }
      return result;
    } catch {
      return null;
    } finally {
      inflightRefreshByToken.delete(refreshToken);
    }
  })();

  inflightRefreshByToken.set(refreshToken, reqPromise);
  return reqPromise;
}

interface EdgeResolvedHost {
  kind:
    | "ADMIN_HOST"
    | "EVENT_SUBDOMAIN"
    | "INFEASIBLE_EVENT_SUBDOMAIN"
    | "EVENT_CUSTOM_DOMAIN"
    | "DOMAIN_CONFIGURING"
    | "UNKNOWN_HOST";
  saasEnabled: boolean;
  host: string;
  tenantId: string | null;
  tenantSlug: string | null;
  tenantStatus: "ACTIVE" | "SUSPENDED" | null;
  eventId: string | null;
  eventSlug: string | null;
  fallbackBaseUrl?: string | null;
}

const EDGE_HOST_CACHE_TTL_MS = 30_000; // <= 60s per §17.5
const edgeHostCache = new Map<
  string,
  { value: EdgeResolvedHost; expiresAt: number }
>();

export function invalidateEdgeHostCache(host?: string): void {
  if (host) {
    edgeHostCache.delete(normalizeHost(host));
  } else {
    edgeHostCache.clear();
  }
}

async function resolveHostInMiddleware(
  host: string,
  requestUrl: string
): Promise<EdgeResolvedHost | null> {
  const cached = edgeHostCache.get(host);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  try {
    const resolveUrl = new URL(
      `/api/public/resolve-host?host=${encodeURIComponent(host)}`,
      requestUrl
    );
    const res = await fetch(resolveUrl, { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as EdgeResolvedHost;
    if (data.kind === "EVENT_SUBDOMAIN" || data.kind === "EVENT_CUSTOM_DOMAIN") {
      edgeHostCache.set(host, {
        value: data,
        expiresAt: Date.now() + EDGE_HOST_CACHE_TTL_MS,
      });
    }
    return data;
  } catch {
    return null;
  }
}

function renderEmbedDisabledResponse(): NextResponse {
  const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Form đăng ký này chưa được mở nhúng | Hệ thống</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f8fafc;color:#1e293b;font-family:'Be Vietnam Pro',system-ui,-apple-system,sans-serif;padding:24px}
    .card{max-width:448px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;text-align:center;box-shadow:0 1px 2px rgba(15,23,42,.05)}
    .icon{width:48px;height:48px;margin:0 auto 12px;border-radius:999px;background:#f1f5f9;color:#64748b;display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:700}
    h1{margin:0 0 6px;font-size:16px;font-weight:700;color:#0f172a}
    p{margin:0;font-size:12px;line-height:1.6;color:#64748b}
  </style>
</head>
<body>
  <div class="card">
    <div class="icon">🔒</div>
    <h1>Form đăng ký này chưa được mở nhúng</h1>
    <p>Tính năng nhúng vào trang web bên ngoài chưa được kích hoạt cho sự kiện này hoặc chưa có trang web được phê duyệt.</p>
  </div>
</body>
</html>`;

  return new NextResponse(html, {
    status: 403,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "frame-ancestors 'none';",
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}

async function applyEmbedCspResponse(
  eventSlug: string,
  request: NextRequest,
  rewriteUrl?: URL
): Promise<NextResponse> {
  let cspValue = "frame-ancestors 'none';";
  let embedEnabled = false;
  let passThroughStatus: "suspended" | "not_found" | null = null;

  try {
    const policyUrl = new URL(
      `/api/public/events/${encodeURIComponent(eventSlug)}`,
      request.url
    );
    const reqHeaders: Record<string, string> = {
      "x-embed-policy": "1",
      host: request.headers.get("host") || "",
    };
    const forwardedHost = request.headers.get("x-forwarded-host");
    if (forwardedHost) {
      reqHeaders["x-forwarded-host"] = forwardedHost;
    }

    const res = await fetch(policyUrl, {
      headers: reqHeaders,
      cache: "no-store",
    });

    if (res.ok) {
      const data = (await res.json()) as {
        embedConfig?: { enabled?: boolean; allowedOrigins?: unknown };
      };
      cspValue = buildEmbedFrameAncestorsHeader(data?.embedConfig);
      embedEnabled =
        Boolean(data?.embedConfig?.enabled) && cspValue !== "frame-ancestors 'none';";
    } else if (res.status === 404) {
      passThroughStatus = "not_found";
    } else if (res.status === 403) {
      passThroughStatus = "suspended";
    }
  } catch {
    cspValue = "frame-ancestors 'none';";
    embedEnabled = false;
  }

  // §26.3: Disabled or empty allowlist returns HTTP 403 neutral HTML without rendering form
  if (!passThroughStatus && !embedEnabled) {
    return renderEmbedDisabledResponse();
  }

  const response = rewriteUrl
    ? NextResponse.rewrite(rewriteUrl)
    : NextResponse.next();

  // §26.3: When enabled, send ONLY Content-Security-Policy frame-ancestors without X-Frame-Options
  if (embedEnabled) {
    response.headers.set("Content-Security-Policy", cspValue);
  } else {
    response.headers.set("Content-Security-Policy", "frame-ancestors 'none';");
    response.headers.set("X-Frame-Options", "DENY");
  }
  response.headers.set("X-Content-Type-Options", "nosniff");
  return response;
}

function unknownHostResponse(pathname: string): NextResponse {
  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      {
        error: {
          code: "DOMAIN_NOT_FOUND",
          message: "Tên miền chưa được cấu hình trên hệ thống.",
        },
      },
      { status: 404 }
    );
  }

  const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Không tìm thấy tên miền | Check-in sự kiện</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f8fafc;color:#0f172a;font-family:system-ui,-apple-system,sans-serif;padding:24px}
    .card{max-width:420px;background:#fff;border:1px solid #e2e8f0;border-radius:20px;padding:32px;text-align:center}
    .badge{display:inline-block;padding:4px 10px;border-radius:999px;background:#f1f5f9;color:#475569;font-size:12px;font-weight:700;margin-bottom:12px}
    h1{margin:0 0 8px;font-size:20px}
    p{margin:0;color:#64748b;font-size:14px;line-height:1.5}
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">404 • DOMAIN_NOT_FOUND</div>
    <h1>Không tìm thấy trang sự kiện</h1>
    <p>Tên miền truy cập chưa được gán cho sự kiện nào trên hệ thống.</p>
  </div>
</body>
</html>`;

  return new NextResponse(html, {
    status: 404,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const rawHost =
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    "";
  const host = normalizeHost(rawHost);

  // 0. Dedicated Sales Host routing (§5.1): never place sales landing at bare wildcard SAAS_ROOT_DOMAIN
  if (isBillingEnabled() && isSalesHost(host)) {
    if (pathname === "/") {
      return NextResponse.rewrite(new URL(`/pricing${search}`, request.url));
    }
    if (pathname.startsWith("/super") || pathname.startsWith("/api/super")) {
      if (!isAdminHost(host)) {
        return new NextResponse(null, { status: 404 });
      }
    }
    return NextResponse.next();
  }

  // 1. SaaS Tier 1 Host-based routing (§17.4, §17.6, §17.8, §19.4.1)
  if (isSaasEnabled() && !isAdminHost(host)) {
    const resolved = await resolveHostInMiddleware(host, request.url);

    if (!resolved || resolved.kind === "UNKNOWN_HOST") {
      return unknownHostResponse(pathname);
    }

    // §17.4 / §17.6: Subdomain requested when infeasible (unowned domain or wildcard off) -> 301 to path link
    if (resolved.kind === "INFEASIBLE_EVENT_SUBDOMAIN" && resolved.eventSlug) {
      const targetBase = (
        resolved.fallbackBaseUrl ||
        getAppPathBaseUrl() ||
        getPrimaryAdminBaseUrl()
      ).replace(/\/+$/, "");

      let targetPath = `/e/${encodeURIComponent(resolved.eventSlug)}${search}`;
      if (pathname === "/embed" || pathname === "/embed/") {
        targetPath = `/e/${encodeURIComponent(resolved.eventSlug)}/embed${search}`;
      } else if (
        pathname.startsWith("/e/") ||
        pathname.startsWith("/t/") ||
        pathname.startsWith("/admin") ||
        pathname.startsWith("/checkin") ||
        pathname.startsWith("/lcd")
      ) {
        targetPath = `${pathname}${search}`;
      }

      return NextResponse.redirect(new URL(`${targetBase}${targetPath}`), 301);
    }

    if (resolved.kind === "DOMAIN_CONFIGURING") {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json(
          {
            error: {
              code: "DOMAIN_CONFIGURING",
              message: "Tên miền đang được cấu hình, vui lòng thử lại sau.",
            },
          },
          { status: 404 }
        );
      }
      const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Tên miền đang được cấu hình</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f8fafc;color:#0f172a;font-family:system-ui,-apple-system,sans-serif;padding:24px}
    .card{max-width:420px;background:#fff;border:1px solid #e2e8f0;border-radius:20px;padding:32px;text-align:center}
    h1{margin:0 0 8px;font-size:20px}
    p{margin:0;color:#64748b;font-size:14px;line-height:1.5}
  </style>
</head>
<body>
  <div class="card">
    <h1>Domain đang được cấu hình</h1>
    <p>Tên miền này đang chờ hoàn tất thiết lập kết nối và bảo mật. Vui lòng quay lại sau ít phút.</p>
  </div>
</body>
</html>`;
      return new NextResponse(html, {
        status: 404,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    if (
      (resolved.kind === "EVENT_SUBDOMAIN" || resolved.kind === "EVENT_CUSTOM_DOMAIN") &&
      resolved.eventSlug
    ) {
      // Admin / Check-in / LCD paths are not served on public event subdomains (§17.6)
      if (
        pathname.startsWith("/admin") ||
        pathname.startsWith("/checkin") ||
        pathname.startsWith("/lcd")
      ) {
        const primaryAdminBase = getPrimaryAdminBaseUrl();
        return NextResponse.redirect(
          new URL(`${pathname}${search}`, primaryAdminBase)
        );
      }

      // Super Admin & Tenant Admin APIs are strictly hidden/blocked on event subdomains
      if (
        pathname.startsWith("/super") ||
        pathname.startsWith("/api/super") ||
        pathname.startsWith("/api/admin") ||
        pathname.startsWith("/api/checkin")
      ) {
        return new NextResponse(null, { status: 404 });
      }

      if (resolved.tenantStatus === "SUSPENDED") {
        if (pathname.startsWith("/api/")) {
          return NextResponse.json(
            { error: { code: "TENANT_SUSPENDED", message: "Tạm dừng" } },
            { status: 403 }
          );
        }
        return NextResponse.rewrite(new URL("/suspended", request.url));
      }

      // Root `/` on `<eventSlug>.<SAAS_ROOT_DOMAIN>` renders the event landing page
      if (pathname === "/") {
        const rewriteUrl = new URL(
          `/e/${encodeURIComponent(resolved.eventSlug)}${search}`,
          request.url
        );
        const res = NextResponse.rewrite(rewriteUrl);
        if (resolved.tenantId) {
          res.headers.set("x-picity-tenant-id", resolved.tenantId);
        }
        res.headers.set("x-picity-event-slug", resolved.eventSlug);
        res.headers.set("x-picity-host-kind", resolved.kind);
        return res;
      }

      // Cross-slug prevention on event subdomain (§12.6)
      const slugRouteMatch = pathname.match(/^\/e\/([^/]+)(\/.*)?$/);
      if (slugRouteMatch) {
        const requestedSlug = decodeURIComponent(slugRouteMatch[1]).toLowerCase();
        if (requestedSlug !== resolved.eventSlug) {
          return new NextResponse(null, { status: 404 });
        }
      }

      const embedSubMatch = pathname.match(/^\/e\/([^/]+)\/embed\/?$/);
      if (embedSubMatch) {
        return applyEmbedCspResponse(
          decodeURIComponent(embedSubMatch[1]),
          request
        );
      }

      if (pathname === "/embed" || pathname === "/embed/") {
        const embedRewriteUrl = new URL(
          `/e/${encodeURIComponent(resolved.eventSlug)}/embed${search}`,
          request.url
        );
        return applyEmbedCspResponse(resolved.eventSlug, request, embedRewriteUrl);
      }

      const res = NextResponse.next();
      if (resolved.tenantId) {
        res.headers.set("x-picity-tenant-id", resolved.tenantId);
      }
      res.headers.set("x-picity-event-slug", resolved.eventSlug);
      res.headers.set("x-picity-host-kind", resolved.kind);
      return res;
    }
  }

  // 2. Dynamic HTTP CSP frame-ancestors on /e/[slug]/embed (§26.3)
  const embedMatch = pathname.match(/^\/e\/([^/]+)\/embed\/?$/);
  if (embedMatch) {
    return applyEmbedCspResponse(decodeURIComponent(embedMatch[1]), request);
  }

  // 3. Auto-refresh expired JWT access tokens via refresh_token on authenticated pages/APIs (12h session continuity)
  const needsAuthSession =
    pathname.startsWith("/super") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/checkin") ||
    pathname.startsWith("/profile") ||
    pathname.startsWith("/api/super") ||
    pathname.startsWith("/api/admin") ||
    pathname.startsWith("/api/auth");

  let effectiveAccessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  let refreshedTokens: { accessToken: string; refreshToken: string; expiresIn: number } | null = null;
  const currentRefreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;

  if (
    needsAuthSession &&
    currentRefreshToken &&
    (!effectiveAccessToken || isJwtExpiredOrNearExpiry(effectiveAccessToken))
  ) {
    refreshedTokens = await refreshSupabaseTokensEdge(currentRefreshToken);
    if (refreshedTokens) {
      effectiveAccessToken = refreshedTokens.accessToken;
    }
  }

  // Protect Admin & Check-in pages (Note: /super enforces SUPER_ADMIN in SSR & returns 404 per §10.6)
  const isProtectedPage =
    pathname.startsWith("/admin") || pathname.startsWith("/checkin");

  if (isProtectedPage && !effectiveAccessToken) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (refreshedTokens) {
    const requestHeaders = new Headers(request.headers);
    const updatedCookies = request.cookies
      .getAll()
      .filter((c) => c.name !== ACCESS_TOKEN_COOKIE && c.name !== REFRESH_TOKEN_COOKIE);
    updatedCookies.push(
      { name: ACCESS_TOKEN_COOKIE, value: refreshedTokens.accessToken },
      { name: REFRESH_TOKEN_COOKIE, value: refreshedTokens.refreshToken }
    );
    requestHeaders.set(
      "cookie",
      updatedCookies.map((c) => `${c.name}=${c.value}`).join("; ")
    );

    const response = NextResponse.next({
      request: { headers: requestHeaders },
    });
    const isProd = process.env.NODE_ENV === "production";
    const sessionMaxAge = 12 * 3600;
    response.cookies.set(ACCESS_TOKEN_COOKIE, refreshedTokens.accessToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: "lax",
      path: "/",
      maxAge: Math.max(refreshedTokens.expiresIn, sessionMaxAge),
    });
    response.cookies.set(REFRESH_TOKEN_COOKIE, refreshedTokens.refreshToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: "lax",
      path: "/",
      maxAge: sessionMaxAge,
    });
    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|images/|assets/|embed.js|api/public/resolve-host|api/public/resolve).*)",
  ],
};
