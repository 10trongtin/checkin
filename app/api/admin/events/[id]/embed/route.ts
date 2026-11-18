import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getEffectiveEventDomainInfo } from "@/lib/saas/domains";
import { getTenantPlanLimits } from "@/lib/saas/limits";
import { can, loadCanContext } from "@/lib/billing/can";
import { logAudit } from "@/lib/audit/log";

export const MAX_EMBED_ORIGINS = 10;

/**
 * Normalizes an origin string according to §26.1:
 * - Adds https:// if missing
 * - Strips trailing slashes, paths, and queries
 * - Lowercases domain
 * - Rejects wildcards, credentials, and non-HTTPS outside Dev/Staging localhost
 */
export function normalizeOrigin(
  input: string,
  options?: { allowLocalhostHttp?: boolean }
): string | null {
  let cleaned = input.trim();
  if (!cleaned) return null;

  // Wildcard is strictly forbidden (§26.1, §26.3, §15)
  if (cleaned.includes("*")) {
    return null;
  }

  if (!cleaned.startsWith("http://") && !cleaned.startsWith("https://")) {
    cleaned = `https://${cleaned}`;
  }

  try {
    const url = new URL(cleaned);
    if (url.username || url.password) {
      return null;
    }

    const hostname = url.hostname.toLowerCase();
    const isLocalHost = hostname === "localhost" || hostname === "127.0.0.1";
    const allowLocalhostHttp =
      options?.allowLocalhostHttp ?? process.env.APP_ENV !== "production";

    if (url.protocol === "http:") {
      if (!isLocalHost || !allowLocalhostHttp) {
        return null;
      }
    } else if (url.protocol !== "https:") {
      return null;
    }

    if (!isLocalHost && (!hostname.includes(".") || hostname.startsWith(".") || hostname.endsWith("."))) {
      return null;
    }

    return url.origin.toLowerCase();
  } catch {
    return null;
  }
}

function buildListenerSnippet(embedOrigin: string): string {
  return `window.addEventListener('message', (e) => {
  if (e.origin !== '${embedOrigin}') return; // chỉ nhận từ khung của hệ thống
  const d = e.data || {};
  if (d.type === 'picity:embed:height') {
    const f = document.querySelector('iframe[src*="/e/' + d.eventSlug + '/embed"]');
    if (f) f.style.height = d.height + 'px';
  }
  if (d.type === 'picity:registration:submitted') {
    // Gắn điểm đo chuyển đổi của bạn tại đây (chỉ nhận eventSlug + outcome)
    // fbq('track', 'CompleteRegistration');
    // gtag('event', 'sign_up', { event_category: d.eventSlug });
  }
});`;
}

async function buildEmbedResponsePayload(
  event: { id: string; slug: string; name: string },
  embedConfig: { enabled: boolean; allowedOrigins: string[] },
  request: NextRequest,
  canEdit: boolean,
  embedFormEnabled = true,
  featureLocked = false
) {
  const host =
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    "localhost:3000";
  const forwardedProto = request.headers.get("x-forwarded-proto");
  const protocol =
    forwardedProto ||
    (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
  const requestOrigin = `${protocol}://${host}`;
  const effective = await getEffectiveEventDomainInfo(
    event.id,
    event.slug,
    process.env.APP_BASE_URL || requestOrigin
  );

  const embedUrl = effective.embedUrl;
  let embedOrigin = requestOrigin;
  try {
    embedOrigin = new URL(embedUrl).origin;
  } catch {
    // Fallback to requestOrigin
  }

  const safeTitleName = event.name.replace(/"/g, "&quot;");
  const iframeSnippet = `<iframe src="${embedUrl}" title="Form đăng ký ${safeTitleName}" style="width:100%;border:0;display:block" loading="lazy"></iframe>`;
  const scriptSnippet = `<script async src="${effective.scriptSrc}" data-event="${event.slug}"></script>`;

  return {
    event: {
      id: event.id,
      slug: event.slug,
      name: event.name,
    },
    canEdit: canEdit && embedFormEnabled && !featureLocked,
    embedFormEnabled,
    featureLocked,
    upgradeUrl: featureLocked ? "/checkout" : null,
    embedConfig,
    embedUrl,
    embedOrigin,
    iframeSnippet,
    scriptSnippet,
    listenerSnippet: buildListenerSnippet(embedOrigin),
    usesSubdomain: effective.usesSubdomain,
    usesCustomDomain: effective.usesCustomDomain,
  };
}

/**
 * API #32: GET & PATCH /api/admin/events/[id]/embed (§9.3, §26)
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getAdminContext(request);
    // §11: Admin and Event Manager assigned to event can inspect embed configuration & snippets
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER"]);
    await requireEventAccess(ctx, id, ["ADMIN", "EVENT_MANAGER"]);

    const [eventList, planInfo, canCtx] = await Promise.all([
      db
        .select()
        .from(schema.events)
        .where(and(eq(schema.events.id, id), eq(schema.events.tenantId, ctx.tenantId)))
        .limit(1),
      getTenantPlanLimits(ctx.tenantId),
      loadCanContext(ctx.tenantId, id),
    ]);

    if (eventList.length === 0) {
      return NextResponse.json(
        { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
        { status: 404 }
      );
    }

    const embedDecision = can(canCtx.tenant, canCtx.event, "use_embed", {
      configuredTierLimits: canCtx.configuredTierLimits,
      catalogLimits: canCtx.catalogLimits,
      activeGrants: canCtx.activeGrants,
      intent: "configure",
    });

    const event = eventList[0];
    const rawConfig = (event.embedConfig as any) || {};
    const embedConfig = {
      enabled: Boolean(rawConfig.enabled),
      allowedOrigins: Array.isArray(rawConfig.allowedOrigins) ? rawConfig.allowedOrigins : [],
    };

    return NextResponse.json(
      await buildEmbedResponsePayload(
        event,
        embedConfig,
        request,
        ctx.role === "ADMIN",
        planInfo.featureFlags.embedFormEnabled,
        !embedDecision.allowed
      )
    );
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi lấy cấu hình nhúng form",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getAdminContext(request);
    // §11: Admin only can update embed settings
    requireRole(ctx, ["ADMIN"]);
    await requireEventAccess(ctx, id, ["ADMIN"]);

    const [{ featureFlags }, canCtx] = await Promise.all([
      getTenantPlanLimits(ctx.tenantId),
      loadCanContext(ctx.tenantId, id),
    ]);
    const embedDecision = can(canCtx.tenant, canCtx.event, "use_embed", {
      configuredTierLimits: canCtx.configuredTierLimits,
      catalogLimits: canCtx.catalogLimits,
      activeGrants: canCtx.activeGrants,
      intent: "configure",
    });
    if (!embedDecision.allowed) {
      return NextResponse.json(
        {
          error: {
            code: embedDecision.code || "PLAN_FEATURE_LOCKED",
            message:
              embedDecision.message ||
              "Tính năng nhúng form vào website dành cho gói Nâng cao. Vui lòng nâng cấp để sử dụng.",
            upgradeUrl: "/checkout",
          },
        },
        { status: embedDecision.statusCode || 403 }
      );
    }
    if (!featureFlags.embedFormEnabled) {
      return NextResponse.json(
        {
          error: {
            code: "PLAN_FEATURE_LOCKED",
            message:
              "Tính năng nhúng biểu mẫu đang tắt cho tổ chức này bởi Quản trị nền tảng.",
          },
        },
        { status: 403 }
      );
    }

    const eventList = await db
      .select()
      .from(schema.events)
      .where(and(eq(schema.events.id, id), eq(schema.events.tenantId, ctx.tenantId)))
      .limit(1);

    if (eventList.length === 0) {
      return NextResponse.json(
        { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
        { status: 404 }
      );
    }

    const event = eventList[0];
    const body = await request.json();

    const enabled = Boolean(body.enabled);
    const rawOrigins = Array.isArray(body.allowedOrigins) ? body.allowedOrigins : [];

    const normalizedOrigins: string[] = [];
    for (const raw of rawOrigins) {
      if (typeof raw !== "string" || !raw.trim()) continue;
      const normalized = normalizeOrigin(raw);
      if (!normalized) {
        return NextResponse.json(
          {
            error: {
              code: "EMBED_ORIGIN_INVALID",
              message: `Địa chỉ trang '${raw}' không hợp lệ hoặc không an toàn. Chỉ chấp nhận tên miền hợp lệ (không chứa *).`,
            },
          },
          { status: 422 }
        );
      }
      if (!normalizedOrigins.includes(normalized)) {
        normalizedOrigins.push(normalized);
      }
    }

    // RULE §26.1: Maximum 10 allowed origins per event
    if (normalizedOrigins.length > MAX_EMBED_ORIGINS) {
      return NextResponse.json(
        {
          error: {
            code: "EMBED_ORIGINS_LIMIT",
            message: `Tối đa ${MAX_EMBED_ORIGINS} trang web được phép nhúng cho mỗi sự kiện (hiện có ${normalizedOrigins.length}).`,
          },
        },
        { status: 422 }
      );
    }

    // RULE §26.1, §15: Bật nhúng mà danh sách allowedOrigins rỗng -> 422 EMBED_ORIGIN_REQUIRED
    if (enabled && normalizedOrigins.length === 0) {
      return NextResponse.json(
        {
          error: {
            code: "EMBED_ORIGIN_REQUIRED",
            message: "Để bật tính năng nhúng, bạn cần cung cấp ít nhất một địa chỉ trang web được phép nhúng.",
          },
        },
        { status: 422 }
      );
    }

    const newEmbedConfig = {
      enabled,
      allowedOrigins: normalizedOrigins,
    };

    await db
      .update(schema.events)
      .set({
        embedConfig: newEmbedConfig,
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(schema.events.id, id), eq(schema.events.tenantId, ctx.tenantId)));

    await logAudit({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "event.embed.update",
      entityType: "event",
      entityId: id,
      detail: {
        enabled: newEmbedConfig.enabled,
        originCount: newEmbedConfig.allowedOrigins.length,
      },
    });

    const payload = await buildEmbedResponsePayload(event, newEmbedConfig, request, true);
    return NextResponse.json({
      ...payload,
      message: "Cập nhật cấu hình nhúng thành công",
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi cập nhật cấu hình nhúng",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
