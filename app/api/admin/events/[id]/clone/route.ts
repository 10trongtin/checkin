import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { cloneAdminEvent } from "@/lib/admin/events";

/**
 * Event Cloning (§10.3, §15)
 * Duplicates event configuration, agencies, attendee types, and time slots.
 * NEVER duplicates registrations, invites, or deliveries.
 */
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
    if (!body.name || !body.startsAt || !body.endsAt) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Tên sự kiện, thời gian bắt đầu và kết thúc là bắt buộc khi nhân bản",
          },
        },
        { status: 422 }
      );
    }

    const cloned = await cloneAdminEvent(ctx.tenantId, ctx.userId, id, {
      name: body.name,
      startsAt: body.startsAt,
      endsAt: body.endsAt,
      registrationDeadline: body.registrationDeadline || body.startsAt,
      slug: body.slug,
      ticketPrefix: body.ticketPrefix,
    });

    return NextResponse.json({ event: cloned }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi nhân bản sự kiện",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
