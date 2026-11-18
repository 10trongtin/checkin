import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { encryptString } from "@/lib/crypto/encryption";
import { dispatchDataPush } from "@/lib/integrations/push";
import { isSystemDataPushEnabled } from "@/lib/super/system-settings";
import { getTenantPlanLimits } from "@/lib/saas/limits";
import { can, loadCanContext } from "@/lib/billing/can";

/**
 * API #30: GET & PATCH & TEST /api/admin/events/[id]/integration (§9.3, §25.8)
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

    const [integrationList, systemDataPushEnabled, planInfo, canCtx] = await Promise.all([
      db
        .select()
        .from(schema.eventIntegrations)
        .where(
          and(
            eq(schema.eventIntegrations.eventId, id),
            eq(schema.eventIntegrations.tenantId, ctx.tenantId)
          )
        )
        .limit(1),
      isSystemDataPushEnabled(),
      getTenantPlanLimits(ctx.tenantId),
      loadCanContext(ctx.tenantId, id),
    ]);

    const webhookDecision = can(canCtx.tenant, canCtx.event, "use_data_push", {
      systemDataPushEnabled,
      configuredTierLimits: canCtx.configuredTierLimits,
      catalogLimits: canCtx.catalogLimits,
      activeGrants: canCtx.activeGrants,
      intent: "configure",
    });

    const dataPushEnabled = systemDataPushEnabled && planInfo.featureFlags.integrationsEnabled;
    const featureLocked = !webhookDecision.allowed && dataPushEnabled;
    const integration = integrationList[0] || null;

    return NextResponse.json({
      dataPushEnabled,
      systemDataPushEnabled,
      integrationsEnabled: planInfo.featureFlags.integrationsEnabled,
      featureLocked,
      upgradeUrl: featureLocked ? "/checkout" : null,
      integration: integration
        ? {
            id: integration.id,
            enabled: integration.enabled,
            effectiveEnabled: Boolean(integration.enabled && dataPushEnabled),
            dataPushEnabled,
            destinationUrl: integration.destinationUrl,
            events: integration.events,
            hasSigningSecret: Boolean(integration.signingSecretEncrypted),
            updatedAt: integration.updatedAt,
          }
        : {
            id: null,
            enabled: false,
            effectiveEnabled: false,
            dataPushEnabled,
            destinationUrl: "",
            events: ["REGISTRATION_CREATED", "REGISTRATION_APPROVED", "CHECKED_IN"],
            hasSigningSecret: false,
            updatedAt: null,
          },
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi lấy cấu hình tích hợp dữ liệu",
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
    // §11: Admin only
    requireRole(ctx, ["ADMIN"]);
    await requireEventAccess(ctx, id, ["ADMIN"]);

    const body = await request.json();
    const destinationUrl = body.destinationUrl ? String(body.destinationUrl).trim() : "";
    const enabled = Boolean(body.enabled);
    const events = Array.isArray(body.events) ? body.events : [];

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
    if (!pushDecision.allowed && enabled) {
      return NextResponse.json(
        {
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
    if (!dataPushEnabled && enabled) {
      return NextResponse.json(
        {
          error: {
            code: "DATA_PUSH_DISABLED_BY_SUPER_ADMIN",
            message: "Tính năng đẩy dữ liệu đang tắt bởi Super Admin",
          },
        },
        { status: 422 }
      );
    }

    if (enabled && (!destinationUrl || !destinationUrl.startsWith("https://"))) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_DESTINATION_URL",
            message: "Địa chỉ nhận dữ liệu phải là một đường dẫn URL bảo mật (HTTPS)",
          },
        },
        { status: 422 }
      );
    }

    const currentList = await db
      .select()
      .from(schema.eventIntegrations)
      .where(
        and(
          eq(schema.eventIntegrations.eventId, id),
          eq(schema.eventIntegrations.tenantId, ctx.tenantId)
        )
      )
      .limit(1);

    let signingSecretEncrypted = currentList[0]?.signingSecretEncrypted || null;
    if (body.signingSecret) {
      signingSecretEncrypted = encryptString(body.signingSecret.trim());
    }

    if (currentList.length > 0) {
      await db
        .update(schema.eventIntegrations)
        .set({
          enabled,
          destinationUrl,
          events,
          signingSecretEncrypted,
          updatedBy: ctx.userId,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(schema.eventIntegrations.id, currentList[0].id));
    } else {
      await db.insert(schema.eventIntegrations).values({
        tenantId: ctx.tenantId,
        eventId: id,
        enabled,
        destinationUrl,
        events,
        signingSecretEncrypted,
        updatedBy: ctx.userId,
      });
    }

    return NextResponse.json({
      message: "Cập nhật cấu hình tích hợp dữ liệu thành công",
      enabled,
      destinationUrl,
      hasSigningSecret: Boolean(signingSecretEncrypted),
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi lưu cấu hình tích hợp dữ liệu",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);
    await requireEventAccess(ctx, id, ["ADMIN"]);

    const dataPushEnabled = await isSystemDataPushEnabled();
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

    const dedupeKey = `test-${id}-${Date.now()}`;
    const result = await dispatchDataPush({
      eventId: id,
      tenantId: ctx.tenantId,
      eventKind: "TEST",
      dedupeKey,
    });

    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi gửi thử nghiệm dữ liệu",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
