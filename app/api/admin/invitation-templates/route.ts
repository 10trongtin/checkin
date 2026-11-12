import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq } from "drizzle-orm";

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
