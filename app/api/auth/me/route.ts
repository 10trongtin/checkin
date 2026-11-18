import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getSessionUser } from "@/lib/auth/context";
import { getSystemSettings } from "@/lib/super/system-settings";
import { normalizePhone } from "@/lib/registration/validation";
import { logAudit } from "@/lib/audit/log";
import { getClientIp } from "@/lib/security/rate-limit";
import { getSuperAdmin2faStatus } from "@/lib/auth/totp";

function buildProfileResponse(
  row: {
    id: string;
    tenantId: string | null;
    name: string;
    email: string;
    phone: string | null;
    avatarUrl: string | null;
    role: string;
    mustChangePassword: boolean;
    passwordChangedAt: string | null;
    lastLoginAt: string | null;
    createdAt: string;
    totpEnabled?: boolean;
  },
  sessionId: string | null | undefined,
  passwordRemindDays: number
) {
  let passwordExpiryWarning = false;
  let passwordAgeDays: number | null = null;
  const referenceIso = row.passwordChangedAt || row.createdAt;
  if (referenceIso) {
    const ageMs = Date.now() - new Date(referenceIso).getTime();
    passwordAgeDays = Math.max(0, Math.floor(ageMs / (24 * 60 * 60 * 1000)));
    passwordExpiryWarning = passwordAgeDays >= passwordRemindDays;
  }

  return {
    userId: row.id,
    id: row.id,
    tenantId: row.tenantId,
    role: row.role,
    name: row.name,
    email: row.email,
    phone: row.phone,
    avatarUrl: row.avatarUrl,
    mustChangePassword: row.mustChangePassword,
    passwordChangedAt: row.passwordChangedAt,
    passwordAgeDays,
    passwordExpiryWarning,
    passwordRemindDays,
    lastLoginAt: row.lastLoginAt,
    totpEnabled: Boolean(row.totpEnabled),
    totpStatus:
      row.role === "SUPER_ADMIN"
        ? getSuperAdmin2faStatus(row.createdAt, Boolean(row.totpEnabled))
        : null,
    sessionId: sessionId ?? null,
  };
}

export async function GET(request: NextRequest) {
  try {
    const ctx = await getSessionUser(request);
    const [row] = await db
      .select({
        id: schema.users.id,
        tenantId: schema.users.tenantId,
        name: schema.users.name,
        email: schema.users.email,
        phone: schema.users.phone,
        avatarUrl: schema.users.avatarUrl,
        role: schema.users.role,
        mustChangePassword: schema.users.mustChangePassword,
        passwordChangedAt: schema.users.passwordChangedAt,
        lastLoginAt: schema.users.lastLoginAt,
        createdAt: schema.users.createdAt,
        totpEnabled: schema.users.totpEnabled,
      })
      .from(schema.users)
      .where(eq(schema.users.id, ctx.userId))
      .limit(1);

    if (!row) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Không tìm thấy người dùng." } },
        { status: 404 }
      );
    }

    const settings = await getSystemSettings();
    return NextResponse.json(
      {
        user: buildProfileResponse(
          row,
          ctx.sessionId,
          settings.security.passwordRemindDays || 180
        ),
      },
      { status: 200 }
    );
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "UNAUTHORIZED",
          message: error.message || "Chưa đăng nhập",
        },
      },
      { status: error.statusCode || 401 }
    );
  }
}

/**
 * API #36: PATCH /api/auth/me — User updates own name, phone, avatarUrl (§11.1).
 * Forbids modifying email, role, tenantId, or another user's profile.
 */
export async function PATCH(request: NextRequest) {
  try {
    const ctx = await getSessionUser(request);
    const body = await request.json().catch(() => ({}));

    if (body?.userId && body.userId !== ctx.userId) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Không tìm thấy người dùng." } },
        { status: 404 }
      );
    }

    if (
      (body?.email !== undefined && String(body.email).trim().toLowerCase() !== ctx.email) ||
      (body?.role !== undefined && body.role !== ctx.role) ||
      (body?.tenantId !== undefined && body.tenantId !== ctx.tenantId)
    ) {
      return NextResponse.json(
        {
          error: {
            code: "FORBIDDEN",
            message: "Bạn không thể tự thay đổi email đăng nhập, vai trò hoặc tổ chức.",
          },
        },
        { status: 403 }
      );
    }

    const updates: Record<string, any> = {
      updatedAt: new Date().toISOString(),
    };

    if (body?.name !== undefined) {
      const cleanName = typeof body.name === "string" ? body.name.trim() : "";
      if (cleanName.length < 2 || cleanName.length > 120) {
        return NextResponse.json(
          {
            error: {
              code: "VALIDATION_ERROR",
              message: "Họ tên phải từ 2 đến 120 ký tự.",
            },
          },
          { status: 422 }
        );
      }
      updates.name = cleanName;
    }

    if (body?.phone !== undefined) {
      const rawPhone = typeof body.phone === "string" ? body.phone.trim() : "";
      if (!rawPhone) {
        updates.phone = null;
      } else {
        const norm = normalizePhone(rawPhone);
        if (!norm.valid) {
          return NextResponse.json(
            {
              error: {
                code: "VALIDATION_ERROR",
                message: "Số điện thoại phải là 10 chữ số Việt Nam (bắt đầu bằng 0).",
              },
            },
            { status: 422 }
          );
        }
        updates.phone = norm.normalized;
      }
    }

    if (body?.avatarUrl !== undefined) {
      if (body.avatarUrl === null || body.avatarUrl === "") {
        updates.avatarUrl = null;
      } else if (typeof body.avatarUrl === "string") {
        updates.avatarUrl = body.avatarUrl.trim();
      }
    }

    const [updated] = await db
      .update(schema.users)
      .set(updates)
      .where(eq(schema.users.id, ctx.userId))
      .returning({
        id: schema.users.id,
        tenantId: schema.users.tenantId,
        name: schema.users.name,
        email: schema.users.email,
        phone: schema.users.phone,
        avatarUrl: schema.users.avatarUrl,
        role: schema.users.role,
        mustChangePassword: schema.users.mustChangePassword,
        passwordChangedAt: schema.users.passwordChangedAt,
        lastLoginAt: schema.users.lastLoginAt,
        createdAt: schema.users.createdAt,
      });

    await logAudit({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "user.profile.update",
      entityType: "user",
      entityId: ctx.userId,
      detail: {
        updatedFields: Object.keys(updates).filter((k) => k !== "updatedAt"),
      },
      ip: getClientIp(request),
    });

    const settings = await getSystemSettings();
    return NextResponse.json(
      {
        user: buildProfileResponse(
          updated,
          ctx.sessionId,
          settings.security.passwordRemindDays || 180
        ),
      },
      { status: 200 }
    );
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Không thể cập nhật hồ sơ cá nhân.",
        },
      },
      { status }
    );
  }
}
