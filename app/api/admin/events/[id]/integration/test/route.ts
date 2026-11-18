import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getAdminContext, requireRole, requireEventAccess } from "@/lib/auth/context";
import { dispatchDataPush } from "@/lib/integrations/push";
import { logAudit } from "@/lib/audit/log";
import { isSystemDataPushEnabled } from "@/lib/super/system-settings";
import { getTenantPlanLimits } from "@/lib/saas/limits";
import { can, loadCanContext } from "@/lib/billing/can";

/**
 * API #30: POST /api/admin/events/[id]/integration/test (§9.3, §25.8)
 * Triggers a synchronous TEST webhook payload delivery to verify destinationUrl & HMAC.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);
    await requireEventAccess(ctx, id, ["ADMIN"]);

    const [systemDataPushEnabled, planInfo, canCtx] = await Promise.all([
      isSystemDataPushEnabled(),
      getTenantPlanLimits(ctx.tenantId),
      loadCanContext(ctx.tenantId, id),
    ]);
    const pushDecision = can(canCtx.tenant, canCtx.event, "use_data_push", {
      systemDataPushEnabled,
      configuredTierLimits: canCtx.configuredTierLimits,
      catalogLimits: canCtx.catalogLimits,
      activeGrants: canCtx.activeGrants,
      intent: "configure",
    });
    if (!pushDecision.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: pushDecision.code || "PLAN_FEATURE_LOCKED",
            message: pushDecision.message || "Tính năng đẩy dữ liệu chưa được mở cho gói hiện tại.",
            upgradeUrl: "/checkout",
          },
        },
        { status: pushDecision.statusCode || 403 }
      );
    }
    const dataPushEnabled = systemDataPushEnabled && planInfo.featureFlags.integrationsEnabled;
    if (!dataPushEnabled) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "DATA_PUSH_DISABLED_BY_SUPER_ADMIN",
            message: "Tính năng đẩy dữ liệu đang tắt bởi Super Admin",
          },
        },
        { status: 422 }
      );
    }

    const [integration] = await db
      .select()
      .from(schema.eventIntegrations)
      .where(
        and(
          eq(schema.eventIntegrations.eventId, id),
          eq(schema.eventIntegrations.tenantId, ctx.tenantId)
        )
      )
      .limit(1);

    if (!integration || !integration.enabled || !integration.destinationUrl) {
      return NextResponse.json(
        {
          error: {
            code: "INTEGRATION_NOT_CONFIGURED",
            message:
              "Vui lòng bật tích hợp và lưu URL Web App / Webhook HTTPS trước khi gửi thử",
          },
        },
        { status: 422 }
      );
    }

    const dedupeKey = `test-${id}-${Date.now()}`;
    const result = await dispatchDataPush({
      eventId: id,
      tenantId: ctx.tenantId,
      eventKind: "TEST",
      dedupeKey,
    });

    await logAudit({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "event.integration.test",
      entityType: "event",
      entityId: id,
      detail: {
        dedupeKey,
        deliveryId: result.deliveryId,
        success: result.success,
        error: result.error || null,
      },
    });

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          deliveryId: result.deliveryId,
          error: {
            code: "WEBHOOK_TEST_FAILED",
            message: result.error || "Webhook đích không phản hồi thành công",
          },
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      deliveryId: result.deliveryId,
      dedupeKey,
      message: "Đã gửi gói tin kiểm thử (TEST) tới Webhook thành công",
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi gửi thử nghiệm webhook tích hợp",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
