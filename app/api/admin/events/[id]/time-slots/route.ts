import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";

/**
 * API #26: Event Time Slots Management (§9.3, §25.3)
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

    const slots = await db
      .select()
      .from(schema.eventTimeSlots)
      .where(
        and(
          eq(schema.eventTimeSlots.tenantId, ctx.tenantId),
          eq(schema.eventTimeSlots.eventId, id)
        )
      )
      .orderBy(schema.eventTimeSlots.sortOrder);

    return NextResponse.json({ timeSlots: slots });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi lấy danh sách khung giờ",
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
    if (!body.label || !body.startsAt || !body.endsAt) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Tên khung giờ, giờ bắt đầu và kết thúc là bắt buộc",
          },
        },
        { status: 422 }
      );
    }

    const starts = new Date(body.startsAt);
    const ends = new Date(body.endsAt);
    if (ends.getTime() <= starts.getTime()) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_TIME_RANGE",
            message: "Thời gian kết thúc phải diễn ra sau thời gian bắt đầu",
          },
        },
        { status: 422 }
      );
    }

    const [created] = await db
      .insert(schema.eventTimeSlots)
      .values({
        tenantId: ctx.tenantId,
        eventId: id,
        label: body.label.trim(),
        startsAt: starts.toISOString(),
        endsAt: ends.toISOString(),
        capacity: body.capacity !== undefined ? body.capacity : null,
        sortOrder: body.sortOrder || 0,
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
      })
      .returning();

    return NextResponse.json({ timeSlot: created }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi tạo khung giờ",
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
    if (!body.slotId) {
      return NextResponse.json(
        { error: { code: "SLOT_ID_REQUIRED", message: "ID khung giờ là bắt buộc" } },
        { status: 422 }
      );
    }

    // Check booked count if capacity is being reduced (§9.3 API #26)
    if (body.capacity !== undefined && body.capacity !== null) {
      const bookedCount = await db
        .select({
          total: sql<number>`coalesce(sum(1 + ${schema.registrations.plannedGuestCount}), 0)`,
        })
        .from(schema.registrations)
        .where(
          and(
            eq(schema.registrations.tenantId, ctx.tenantId),
            eq(schema.registrations.eventId, id),
            eq(schema.registrations.timeSlotId, body.slotId),
            sql`${schema.registrations.status} in ('PENDING_APPROVAL', 'REGISTERED', 'CHECKED_IN')`
          )
        );

      const currentlyBooked = Number(bookedCount[0]?.total) || 0;
      if (body.capacity < currentlyBooked) {
        return NextResponse.json(
          {
            error: {
              code: "SLOT_CAPACITY_BELOW_BOOKED",
              message: `Không thể giảm sức chứa xuống ${body.capacity} vì đã có ${currentlyBooked} người đăng ký giữ chỗ trong khung giờ này.`,
            },
          },
          { status: 422 }
        );
      }
    }

    const patch: any = {};
    if (body.label !== undefined) patch.label = body.label.trim();
    if (body.startsAt !== undefined) patch.startsAt = new Date(body.startsAt).toISOString();
    if (body.endsAt !== undefined) patch.endsAt = new Date(body.endsAt).toISOString();
    if (body.capacity !== undefined) patch.capacity = body.capacity;
    if (body.sortOrder !== undefined) patch.sortOrder = body.sortOrder;
    if (body.isActive !== undefined) patch.isActive = body.isActive;

    const [updated] = await db
      .update(schema.eventTimeSlots)
      .set(patch)
      .where(
        and(
          eq(schema.eventTimeSlots.id, body.slotId),
          eq(schema.eventTimeSlots.tenantId, ctx.tenantId),
          eq(schema.eventTimeSlots.eventId, id)
        )
      )
      .returning();

    return NextResponse.json({ timeSlot: updated });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi cập nhật khung giờ",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
