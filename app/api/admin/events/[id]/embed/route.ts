import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getEffectiveEventDomainInfo } from "@/lib/saas/domains";

/**
 * Normalizes an origin string according to §26.1:
 * - Adds https:// if missing
 * - Strips trailing slashes, paths, and queries
 * - Lowercases domain
 * - Validates host and protocol
 */
export function normalizeOrigin(input: string): string | null {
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
    // Protocol must be https unless localhost
    if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      return null;
    }
    // Return origin without trailing slash
    return url.origin.toLowerCase();
  } catch (e) {
    return null;
  }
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
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER", "VIEWER"]);
    await requireEventAccess(ctx, id, ["ADMIN", "EVENT_MANAGER", "VIEWER"]);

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
    const embedConfig = (event.embedConfig as any) || { enabled: false, allowedOrigins: [] };

    const host = request.headers.get("host") || "localhost:3000";
    const protocol = host.startsWith("localhost") ? "http" : "https";
    const requestOrigin = `${protocol}://${host}`;
    const effective = await getEffectiveEventDomainInfo(event.id, event.slug, requestOrigin);

    const embedUrl = effective.embedUrl;
    const iframeSnippet = `<iframe src="${embedUrl}" title="Form đăng ký ${event.name}" style="width:100%;border:0;display:block" loading="lazy"></iframe>`;
    const scriptSnippet = `<script async src="${effective.scriptSrc}" data-event="${event.slug}"></script>`;

    return NextResponse.json({
      embedConfig,
      embedUrl,
      iframeSnippet,
      scriptSnippet,
      usesSubdomain: effective.usesSubdomain,
      usesCustomDomain: effective.usesCustomDomain,
    });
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
              message: `Tên miền '${raw}' không hợp lệ hoặc chứa ký tự đại diện (*). Chỉ chấp nhận địa chỉ tên miền đầy đủ.`,
            },
          },
          { status: 422 }
        );
      }
      if (!normalizedOrigins.includes(normalized)) {
        normalizedOrigins.push(normalized);
      }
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
      .where(eq(schema.events.id, id));

    return NextResponse.json({
      embedConfig: newEmbedConfig,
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
