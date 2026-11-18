import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { getTenantPlanLimits } from "@/lib/saas/limits";

/**
 * GET /api/checkin/context?eventId=<uuid> (§10.1)
 * Returns realtime counters and walk-in metadata for authorized reception staff
 * without exposing Admin-only endpoints or requiring the LCD token.
 */
export async function GET(request: NextRequest) {
  try {
    const eventId = request.nextUrl.searchParams.get("eventId")?.trim();
    if (!eventId) {
      return NextResponse.json(
        { error: { code: "EVENT_ID_REQUIRED", message: "Mã sự kiện là bắt buộc" } },
        { status: 400 }
      );
    }

    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER", "RECEPTIONIST"]);
    await requireEventAccess(ctx, eventId, ["ADMIN", "EVENT_MANAGER", "RECEPTIONIST"]);

    const [eventRows, regCounts, agencies, attendeeTypes, timeSlots, planInfo] = await Promise.all([
      db
        .select({
          id: schema.events.id,
          tenantId: schema.events.tenantId,
          slug: schema.events.slug,
          name: schema.events.name,
          startsAt: schema.events.startsAt,
          endsAt: schema.events.endsAt,
          location: schema.events.location,
          slotsEnabled: schema.events.slotsEnabled,
          companionsEnabled: schema.events.companionsEnabled,
          formConfig: schema.events.formConfig,
        })
        .from(schema.events)
        .where(
          and(
            eq(schema.events.tenantId, ctx.tenantId),
            eq(schema.events.id, eventId)
          )
        )
        .limit(1),
      db
        .select({
          totalRegistered: sql<number>`count(*)::int`,
          totalCheckedIn: sql<number>`count(case when ${schema.registrations.status} = 'CHECKED_IN' then 1 end)::int`,
        })
        .from(schema.registrations)
        .where(
          and(
            eq(schema.registrations.tenantId, ctx.tenantId),
            eq(schema.registrations.eventId, eventId),
            sql`${schema.registrations.status} not in ('CANCELLED', 'REJECTED')`
          )
        ),
      db
        .select({
          id: schema.agencies.id,
          name: schema.agencies.name,
        })
        .from(schema.agencies)
        .where(
          and(
            eq(schema.agencies.tenantId, ctx.tenantId),
            eq(schema.agencies.eventId, eventId),
            eq(schema.agencies.isActive, true)
          )
        )
        .orderBy(schema.agencies.sortOrder),
      db
        .select({
          id: schema.attendeeTypes.id,
          code: schema.attendeeTypes.code,
          name: schema.attendeeTypes.name,
          colorHex: schema.attendeeTypes.colorHex,
        })
        .from(schema.attendeeTypes)
        .where(
          and(
            eq(schema.attendeeTypes.tenantId, ctx.tenantId),
            eq(schema.attendeeTypes.eventId, eventId),
            eq(schema.attendeeTypes.isActive, true)
          )
        )
        .orderBy(schema.attendeeTypes.sortOrder),
      db
        .select({
          id: schema.eventTimeSlots.id,
          label: schema.eventTimeSlots.label,
        })
        .from(schema.eventTimeSlots)
        .where(
          and(
            eq(schema.eventTimeSlots.tenantId, ctx.tenantId),
            eq(schema.eventTimeSlots.eventId, eventId),
            eq(schema.eventTimeSlots.isActive, true)
          )
        )
        .orderBy(schema.eventTimeSlots.sortOrder),
      getTenantPlanLimits(ctx.tenantId),
    ]);

    const eventMeta = eventRows[0] || null;

    return NextResponse.json({
      userRole: ctx.role,
      walkInEnabled: planInfo.featureFlags.walkInEnabled,
      event: eventMeta,
      stats: {
        registered: regCounts[0]?.totalRegistered || 0,
        checkedIn: regCounts[0]?.totalCheckedIn || 0,
      },
      agencies,
      attendeeTypes,
      timeSlots: eventMeta?.slotsEnabled ? timeSlots : [],
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi lấy thông tin quầy check-in",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
