import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole, requireEventAccess } from "@/lib/auth/context";
import { softDeleteRegistration } from "@/lib/admin/registrations";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and } from "drizzle-orm";

// DELETE /api/admin/registrations/[id] — Soft delete registration into Trash (§28.5)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER"]);

    const { id: registrationId } = await params;

    // Check event assignment if caller is EVENT_MANAGER
    if (ctx.role === "EVENT_MANAGER") {
      const [reg] = await db
        .select({ eventId: schema.registrations.eventId })
        .from(schema.registrations)
        .where(
          and(
            eq(schema.registrations.id, registrationId),
            eq(schema.registrations.tenantId, ctx.tenantId)
          )
        )
        .limit(1);

      if (!reg) {
        return NextResponse.json(
          { error: "Không tìm thấy thông tin đăng ký", code: "REGISTRATION_NOT_FOUND" },
          { status: 404 }
        );
      }

      await requireEventAccess(ctx, reg.eventId, ["EVENT_MANAGER"]);
    }

    const result = await softDeleteRegistration(ctx.tenantId, ctx.userId, registrationId);
    return NextResponse.json(result);
  } catch (error: any) {
    const status = error.statusCode || 500;
    return NextResponse.json(
      {
        error: error.message || "Không thể xoá đăng ký",
        code: error.code || "INTERNAL_ERROR",
      },
      { status }
    );
  }
}
