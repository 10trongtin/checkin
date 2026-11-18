import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getSuperAdminContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit/log";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

const INCIDENT_ACTION = "system.incident.log";

/**
 * Manual Incident Log (Group 6, §28.6 step 6):
 * Stores immutable incident entries in audit_logs (when, impact, rootCause, resolution).
 */
export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const rows = await db
      .select({
        id: schema.auditLogs.id,
        actorUserId: schema.auditLogs.actorUserId,
        actorName: schema.users.name,
        actorEmail: schema.users.email,
        detail: schema.auditLogs.detail,
        createdAt: schema.auditLogs.createdAt,
      })
      .from(schema.auditLogs)
      .leftJoin(schema.users, eq(schema.auditLogs.actorUserId, schema.users.id))
      .where(
        and(
          eq(schema.auditLogs.action, INCIDENT_ACTION),
          eq(schema.auditLogs.entityType, "incident")
        )
      )
      .orderBy(desc(schema.auditLogs.createdAt))
      .limit(100);

    return NextResponse.json({
      incidents: rows.map((r) => {
        const d = (r.detail as Record<string, any>) || {};
        return {
          id: r.id,
          occurredAt: d.occurredAt || r.createdAt,
          impact: d.impact || "",
          rootCause: d.rootCause || "",
          resolution: d.resolution || "",
          severity: d.severity || "HIGH",
          actorName: r.actorName || r.actorEmail || "Super Admin",
          createdAt: r.createdAt,
        };
      }),
    });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải nhật ký sự cố");
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    const occurredAt = typeof body.occurredAt === "string" && body.occurredAt.trim()
      ? body.occurredAt.trim()
      : new Date().toISOString();
    const impact = typeof body.impact === "string" ? body.impact.trim() : "";
    const rootCause = typeof body.rootCause === "string" ? body.rootCause.trim() : "";
    const resolution = typeof body.resolution === "string" ? body.resolution.trim() : "";
    const severity = body.severity === "CRITICAL" || body.severity === "MEDIUM" ? body.severity : "HIGH";

    if (!impact || !rootCause || !resolution) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Vui lòng nhập đầy đủ: ảnh hưởng gì, nguyên nhân và cách sửa.",
          },
        },
        { status: 422 }
      );
    }

    await logAudit({
      tenantId: null,
      actorUserId: ctx.userId,
      action: INCIDENT_ACTION,
      entityType: "incident",
      entityId: null,
      detail: {
        occurredAt,
        impact,
        rootCause,
        resolution,
        severity,
      },
      ip: getClientIp(request),
    });

    return NextResponse.json({ success: true, message: "Đã ghi nhận nhật ký sự cố." }, { status: 201 });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi ghi nhật ký sự cố");
  }
}
