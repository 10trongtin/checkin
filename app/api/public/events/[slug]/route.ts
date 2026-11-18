import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getPublicEventData } from "@/lib/registration/service";
import { assertHostAllowsEvent } from "@/lib/saas/host";
import { isSystemLockdownEnabled } from "@/lib/super/system-settings";
import { isBillingEnabled } from "@/lib/billing/config";
import { can, loadCanContext } from "@/lib/billing/can";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    if (await isSystemLockdownEnabled()) {
      return NextResponse.json(
        {
          error: {
            code: "SYSTEM_LOCKDOWN",
            message: "Hệ thống đang tạm khoá bảo trì khẩn cấp. Vui lòng thử lại sau.",
          },
        },
        { status: 503 }
      );
    }
    const { slug } = await context.params;
    if (!slug) {
      return NextResponse.json(
        { error: { code: "SLUG_REQUIRED", message: "Mã sự kiện là bắt buộc" } },
        { status: 400 }
      );
    }

    const host = request.headers.get("x-forwarded-host") || request.headers.get("host");

    // Ultra-fast path for middleware CSP / 403 frame guard (§26.3): single joined query
    if (request.headers.get("x-embed-policy") === "1") {
      const cleanSlug = slug.trim().toLowerCase();
      const rows = await db
        .select({
          eventId: schema.events.id,
          eventSlug: schema.events.slug,
          tenantId: schema.events.tenantId,
          embedConfig: schema.events.embedConfig,
          tenantStatus: schema.tenants.status,
        })
        .from(schema.events)
        .leftJoin(schema.tenants, eq(schema.events.tenantId, schema.tenants.id))
        .where(eq(schema.events.slug, cleanSlug))
        .limit(1);

      if (rows.length === 0) {
        return NextResponse.json(
          { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
          { status: 404 }
        );
      }

      const row = rows[0];
      const hostCheck = await assertHostAllowsEvent(host, row.eventId, row.eventSlug, row.tenantId);
      if (!hostCheck.allowed) {
        return NextResponse.json(
          { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
          { status: 404 }
        );
      }
      if (hostCheck.suspended || row.tenantStatus === "SUSPENDED") {
        return NextResponse.json(
          { error: { code: "TENANT_SUSPENDED", message: "Tạm dừng" } },
          { status: 403 }
        );
      }

      const rawEmbed = (row.embedConfig as any) || {};
      let effectiveEmbedEnabled = Boolean(rawEmbed.enabled);
      if (effectiveEmbedEnabled && isBillingEnabled()) {
        const canCtx = await loadCanContext(row.tenantId, row.eventId);
        const embedDecision = can(canCtx.tenant, canCtx.event, "use_embed", {
          configuredTierLimits: canCtx.configuredTierLimits,
          catalogLimits: canCtx.catalogLimits,
          activeGrants: canCtx.activeGrants,
          intent: "execute",
        });
        if (!embedDecision.allowed) {
          effectiveEmbedEnabled = false;
        }
      }
      return NextResponse.json(
        {
          slug: row.eventSlug,
          embedConfig: {
            enabled: effectiveEmbedEnabled,
            allowedOrigins: effectiveEmbedEnabled && Array.isArray(rawEmbed.allowedOrigins)
              ? rawEmbed.allowedOrigins
              : [],
          },
        },
        {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          },
        }
      );
    }

    const data = await getPublicEventData(slug);
    if (!data) {
      return NextResponse.json(
        { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
        { status: 404 }
      );
    }

    const hostCheck = await assertHostAllowsEvent(
      host,
      data.event.id,
      data.event.slug,
      data.tenantId || ""
    );
    if (!hostCheck.allowed) {
      return NextResponse.json(
        { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
        { status: 404 }
      );
    }
    if (hostCheck.suspended || data.tenantStatus === "SUSPENDED") {
      return NextResponse.json(
        { error: { code: "TENANT_SUSPENDED", message: "Tạm dừng" } },
        { status: 403 }
      );
    }

    return NextResponse.json(data, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi xử lý hệ thống",
        },
      },
      { status: 500 }
    );
  }
}
