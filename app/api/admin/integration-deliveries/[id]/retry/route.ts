import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getAdminContext, requireRole, requireEventAccess } from "@/lib/auth/context";
import { dispatchDataPush } from "@/lib/integrations/push";
import { logAudit } from "@/lib/audit/log";
import { isSystemDataPushEnabled } from "@/lib/super/system-settings";
import { getTenantPlanLimits } from "@/lib/saas/limits";

/**
 * API #30: POST /api/admin/integration-deliveries/[id]/retry (§9.3, §25.8)
 * Retries sending a failed/queued integration delivery with its original dedupeKey.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const [delivery] = await db
      .select()
      .from(schema.integrationDeliveries)
      .where(
        and(
          eq(schema.integrationDeliveries.id, id),
          eq(schema.integrationDeliveries.tenantId, ctx.tenantId)
        )
      )
      .limit(1);

    if (!delivery) {
      return NextResponse.json(
        {
          error: {
            code: "DELIVERY_NOT_FOUND",
            message: "Không tìm thấy bản ghi đẩy dữ liệu tích hợp",
          },
        },
        { status: 404 }
      );
    }

    await requireEventAccess(ctx, delivery.eventId, ["ADMIN"]);

    const [systemDataPushEnabled, planInfo] = await Promise.all([
      isSystemDataPushEnabled(),
      getTenantPlanLimits(ctx.tenantId),
    ]);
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

    await db
      .update(schema.integrationDeliveries)
      .set({
        status: "QUEUED",
        updatedAt: new Date().toISOString(),
      })
      .where(
        and(
          eq(schema.integrationDeliveries.id, delivery.id),
          eq(schema.integrationDeliveries.tenantId, ctx.tenantId)
        )
      );

    const result = await dispatchDataPush({
      eventId: delivery.eventId,
      tenantId: ctx.tenantId,
      registrationId: delivery.registrationId,
      eventKind: delivery.eventKind,
      dedupeKey: delivery.dedupeKey,
    });

    await logAudit({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "integration.delivery.retry",
      entityType: "integration_delivery",
      entityId: delivery.id,
      detail: {
        eventId: delivery.eventId,
        dedupeKey: delivery.dedupeKey,
        success: result.success,
        error: result.error || null,
      },
    });

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          deliveryId: delivery.id,
          error: {
            code: "WEBHOOK_RETRY_FAILED",
            message: result.error || "Thử lại gửi webhook không thành công",
          },
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      deliveryId: delivery.id,
      message: "Đã gửi lại gói dữ liệu thành công",
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi gửi lại gói dữ liệu tích hợp",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
