import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and } from "drizzle-orm";

/**
 * API #25: Attendee Types Management (§9.3, §25.2)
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

    const types = await db
      .select()
      .from(schema.attendeeTypes)
      .where(
        and(
          eq(schema.attendeeTypes.tenantId, ctx.tenantId),
          eq(schema.attendeeTypes.eventId, id)
        )
      )
      .orderBy(schema.attendeeTypes.sortOrder);

    return NextResponse.json({ attendeeTypes: types });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi lấy danh sách loại người tham dự",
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
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER"]);
    await requireEventAccess(ctx, id, ["ADMIN", "EVENT_MANAGER"]);

    const body = await request.json();
    if (!body.code || !body.name || !body.colorHex) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Mã loại, tên loại và màu đại diện là bắt buộc",
          },
        },
        { status: 422 }
      );
    }

    const [created] = await db
      .insert(schema.attendeeTypes)
      .values({
        tenantId: ctx.tenantId,
        eventId: id,
        code: body.code.toUpperCase().trim(),
        name: body.name.trim(),
        colorHex: body.colorHex,
        quota: body.quota !== undefined ? body.quota : null,
        publicSelectable: Boolean(body.publicSelectable),
        receptionNote: body.receptionNote || null,
        sortOrder: body.sortOrder || 0,
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
      })
      .returning();

    return NextResponse.json({ attendeeType: created }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi tạo loại người tham dự",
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
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER"]);
    await requireEventAccess(ctx, id, ["ADMIN", "EVENT_MANAGER"]);

    const body = await request.json();
    if (!body.typeId) {
      return NextResponse.json(
        { error: { code: "TYPE_ID_REQUIRED", message: "ID loại người tham dự là bắt buộc" } },
        { status: 422 }
      );
    }

    const patch: any = {};
    if (body.name !== undefined) patch.name = body.name.trim();
    if (body.colorHex !== undefined) patch.colorHex = body.colorHex;
    if (body.quota !== undefined) patch.quota = body.quota;
    if (body.publicSelectable !== undefined) patch.publicSelectable = body.publicSelectable;
    if (body.receptionNote !== undefined) patch.receptionNote = body.receptionNote;
    if (body.sortOrder !== undefined) patch.sortOrder = body.sortOrder;
    if (body.isActive !== undefined) patch.isActive = body.isActive;

    const [updated] = await db
      .update(schema.attendeeTypes)
      .set(patch)
      .where(
        and(
          eq(schema.attendeeTypes.id, body.typeId),
          eq(schema.attendeeTypes.tenantId, ctx.tenantId),
          eq(schema.attendeeTypes.eventId, id)
        )
      )
      .returning();

    return NextResponse.json({ attendeeType: updated });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi cập nhật loại người tham dự",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
