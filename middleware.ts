import { NextRequest, NextResponse } from "next/server";
import { buildEmbedFrameAncestorsHeader } from "@/lib/security/embed-csp";
import {
  isSaasEnabled,
  isAdminHost,
  normalizeHost,
  getPrimaryAdminBaseUrl,
} from "@/lib/saas/config";

const ACCESS_TOKEN_COOKIE = "picity_sb_access_token";

interface EdgeResolvedHost {
  kind:
    | "ADMIN_HOST"
    | "EVENT_SUBDOMAIN"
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

async function applyEmbedCspResponse(
  eventSlug: string,
  request: NextRequest,
  rewriteUrl?: URL
): Promise<NextResponse> {
  let cspValue = "frame-ancestors 'none';";

  try {
    const policyUrl = new URL(
      `/api/public/events/${encodeURIComponent(eventSlug)}`,
      request.url
    );
    const res = await fetch(policyUrl, {
      headers: {
        "x-embed-policy": "1",
        host: request.headers.get("host") || "",
      },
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

  const response = rewriteUrl
    ? NextResponse.rewrite(rewriteUrl)
    : NextResponse.next();
  response.headers.set("Content-Security-Policy", cspValue);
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
  <title>Không tìm thấy tên miền | Picity Check-in</title>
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

  // 1. SaaS Tier 1 Host-based routing (§17.4, §17.6, §17.8, §19.4.1)
  if (isSaasEnabled() && !isAdminHost(host)) {
    const resolved = await resolveHostInMiddleware(host, request.url);

    if (!resolved || resolved.kind === "UNKNOWN_HOST") {
      return unknownHostResponse(pathname);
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

  // 3. Protect Admin & Check-in pages (Note: /super enforces SUPER_ADMIN in SSR & returns 404 per §10.6)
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
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|images/|assets/|embed.js|api/public/resolve-host|api/public/resolve).*)",
  ],
};
