import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { renderInvitationCard } from "@/lib/ticket/render";
import { resolveCardBrandOverride, resolveEventTemplateSelection, resolveImageAsDataUrl } from "@/lib/ticket/render-service";
import { signTicket } from "@/lib/ticket/crypto";
import { getEffectiveEventDomainInfo } from "@/lib/saas/domains";
import { EventInvitationConfig, normalizeCustomInvitationLayout } from "@/lib/templates";

const SAMPLE_LONGEST_NAME = "Nguyễn Thị Phương Thảo — Giám Đốc Kinh Doanh Khu Vực";

/**
 * API #24: GET /api/admin/invitation-templates (§9.3, §19.2)
 * Returns active system invitation templates for the template picker in Wizard Step 3.
 */
export async function GET(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER", "VIEWER"]);

    const templates = await db
      .select({
        id: schema.invitationTemplates.id,
        key: schema.invitationTemplates.key,
        name: schema.invitationTemplates.name,
        layout: schema.invitationTemplates.layout,
        isSystem: schema.invitationTemplates.isSystem,
        sortOrder: schema.invitationTemplates.sortOrder,
      })
      .from(schema.invitationTemplates)
      .where(eq(schema.invitationTemplates.isActive, true))
      .orderBy(schema.invitationTemplates.sortOrder);

    return NextResponse.json({ templates });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi lấy danh sách mẫu thiệp",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}

/**
 * POST /api/admin/invitation-templates (§19.2)
 * Renders a 1080x1350 preview card on the server with the longest sample name
 * so Admin can verify text wrapping/no-overflow and scannable QR before saving.
 */
export async function POST(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER"]);

    const body = await request.json();
    const eventId = String(body.eventId || "").trim();
    if (!eventId) {
      return NextResponse.json(
        { error: { code: "EVENT_ID_REQUIRED", message: "Thiếu mã sự kiện" } },
        { status: 422 }
      );
    }

    await requireEventAccess(ctx, eventId, ["ADMIN", "EVENT_MANAGER"]);

    const [event] = await db
      .select()
      .from(schema.events)
      .where(and(eq(schema.events.id, eventId), eq(schema.events.tenantId, ctx.tenantId)))
      .limit(1);

    if (!event) {
      return NextResponse.json(
        { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
        { status: 404 }
      );
    }

    const invCfg = (body.invitationConfig || event.invitationConfig || {}) as EventInvitationConfig;
    const isCustom = invCfg.templateMode === "CUSTOM_IMAGE";
    const sampleTicketCode = `${event.ticketPrefix || "PCT"}-MAU888`;
    const sampleSig = signTicket(sampleTicketCode, event.id);

    const [templateSel, brandOverride, domainInfo, resolvedBg] = await Promise.all([
      resolveEventTemplateSelection(invCfg),
      resolveCardBrandOverride(event),
      getEffectiveEventDomainInfo(event.id, event.slug),
      isCustom && invCfg.customBackgroundUrl
        ? resolveImageAsDataUrl(invCfg.customBackgroundUrl)
        : Promise.resolve(null),
    ]);

    const pngBuffer = await renderInvitationCard({
      ticketCode: sampleTicketCode,
      signature: sampleSig,
      eventName: String(body.eventName || event.name),
      startsAt: event.startsAt,
      location: String(body.location || event.location),
      fullName: String(body.sampleName || SAMPLE_LONGEST_NAME),
      agencyName: "Sàn Picity Sky Park — Khu Vực Thủ Đức",
      attendeeTypeName: "Khách",
      templateKey: templateSel.templateKey,
      templateLayout: templateSel.templateLayout,
      templateMode: isCustom ? "CUSTOM_IMAGE" : "SYSTEM",
      customBackgroundUrl: resolvedBg,
      customLayout: isCustom ? normalizeCustomInvitationLayout(invCfg.customLayout) : undefined,
      brandOverride,
      domain: domainInfo.baseUrl,
    });

    return NextResponse.json({
      imageDataUrl: `data:image/png;base64,${pngBuffer.toString("base64")}`,
      width: 1080,
      height: 1350,
      ticketCode: sampleTicketCode,
      sampleName: String(body.sampleName || SAMPLE_LONGEST_NAME),
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "PREVIEW_RENDER_ERROR",
          message: error.message || "Không thể tạo bản xem thử thiệp",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
