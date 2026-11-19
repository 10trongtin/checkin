import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import {
  getSystemSettings,
  updateSystemSettings,
} from "@/lib/super/system-settings";
import { getSystemEmailSettingsView, updateSystemEmailSettings } from "@/lib/super/tenants";
import { getClientIp } from "@/lib/security/rate-limit";
import { invalidateEdgeHostCache } from "@/middleware";

/**
 * API #33: GET & PATCH /api/super/settings (§9.3, §10.6, §17.4/§17.6)
 * Manages system-wide settings: SaaS defaults + wildcard readiness, system email,
 * account security policy, and operational defaults.
 */
export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const [settings, email] = await Promise.all([
      getSystemSettings(),
      getSystemEmailSettingsView(),
    ]);

    return NextResponse.json({
      dataPushEnabled: settings.operational.dataPushEnabled !== false,
      settings: {
        ...settings,
        email,
      },
    });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: status === 404 ? "Not Found" : error.message || "Lỗi tải cấu hình hệ thống",
        },
      },
      { status }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    const ip = getClientIp(request);

    if (body?.saas?.rootDomain !== undefined) {
      return NextResponse.json(
        {
          error: {
            code: "ENV_READONLY",
            message:
              "SAAS_ROOT_DOMAIN là biến môi trường deploy, không thể sửa qua API — cần cập nhật env và deploy lại.",
          },
        },
        { status: 422 }
      );
    }

    const operationalPatch =
      body?.dataPushEnabled !== undefined
        ? {
            ...(body?.operational || {}),
            dataPushEnabled: Boolean(body.dataPushEnabled),
          }
        : body?.operational;

    const updated = await updateSystemSettings(
      ctx.userId,
      {
        saas: body?.saas,
        security: body?.security,
        operational: operationalPatch,
        systemEmailTemplates: body?.systemEmailTemplates,
        systemBranding: body?.systemBranding,
      },
      ip
    );

    if (body?.email && typeof body.email === "object") {
      await updateSystemEmailSettings(ctx.userId, body.email, ip);
    }

    invalidateEdgeHostCache();
    const [refreshedSettings, email] = await Promise.all([
      getSystemSettings(),
      getSystemEmailSettingsView(),
    ]);

    return NextResponse.json({
      dataPushEnabled: refreshedSettings.operational.dataPushEnabled !== false,
      settings: {
        ...refreshedSettings,
        email,
      },
      message: "Cập nhật cấu hình hệ thống thành công",
    });
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: status === 404 ? "Not Found" : error.message || "Lỗi cập nhật cấu hình hệ thống",
        },
      },
      { status }
    );
  }
}
