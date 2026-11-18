import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getAdminContext, requireRole, requireEventAccess } from "@/lib/auth/context";
import { isSystemDataPushEnabled } from "@/lib/super/system-settings";

/**
 * API #30: GET /api/admin/events/[id]/integration/deliveries (§9.3, §25.8)
 * Returns webhook delivery logs & summary counts for the event.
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

    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status");
    const limitParam = Math.min(Math.max(Number(searchParams.get("limit")) || 50, 1), 200);

    const conditions = [
      eq(schema.integrationDeliveries.tenantId, ctx.tenantId),
      eq(schema.integrationDeliveries.eventId, id),
    ];

    if (statusParam === "QUEUED" || statusParam === "SENT" || statusParam === "FAILED") {
      conditions.push(eq(schema.integrationDeliveries.status, statusParam));
    }

    const [agg] = await db
      .select({
        total: sql<number>`count(*)::int`,
        sent: sql<number>`count(*) filter (where ${schema.integrationDeliveries.status} = 'SENT')::int`,
        queued: sql<number>`count(*) filter (where ${schema.integrationDeliveries.status} = 'QUEUED')::int`,
        failed: sql<number>`count(*) filter (where ${schema.integrationDeliveries.status} = 'FAILED')::int`,
      })
      .from(schema.integrationDeliveries)
      .where(
        and(
          eq(schema.integrationDeliveries.tenantId, ctx.tenantId),
          eq(schema.integrationDeliveries.eventId, id)
        )
      );

    const deliveries = await db
      .select({
        id: schema.integrationDeliveries.id,
        eventKind: schema.integrationDeliveries.eventKind,
        dedupeKey: schema.integrationDeliveries.dedupeKey,
        status: schema.integrationDeliveries.status,
        attempts: schema.integrationDeliveries.attempts,
        lastError: schema.integrationDeliveries.lastError,
        sentAt: schema.integrationDeliveries.sentAt,
        createdAt: schema.integrationDeliveries.createdAt,
        updatedAt: schema.integrationDeliveries.updatedAt,
        registrationId: schema.integrationDeliveries.registrationId,
        fullName: schema.registrations.fullName,
        ticketCode: schema.registrations.ticketCode,
      })
      .from(schema.integrationDeliveries)
      .leftJoin(
        schema.registrations,
        eq(schema.integrationDeliveries.registrationId, schema.registrations.id)
      )
      .where(and(...conditions))
      .orderBy(desc(schema.integrationDeliveries.createdAt))
      .limit(limitParam);

    const dataPushEnabled = await isSystemDataPushEnabled();

    return NextResponse.json({
      dataPushEnabled,
      summary: {
        total: Number(agg?.total) || 0,
        sent: Number(agg?.sent) || 0,
        queued: Number(agg?.queued) || 0,
        failed: Number(agg?.failed) || 0,
      },
      deliveries,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi tải lịch sử đẩy dữ liệu tích hợp",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
