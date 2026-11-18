import { desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { dataSnapshots, events } from "@/db/schema";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { getClientIp } from "@/lib/security/rate-limit";
import { listDataSubjectRequests } from "@/lib/super/data-subject-requests";
import { listRestoreRequests } from "@/lib/super/snapshots";
import { listTrashItems, restoreTrashItem } from "@/lib/super/trash";

const RestoreTrashSchema = z.object({
  id: z.string().uuid(),
  itemType: z.enum(["EVENT", "REGISTRATION"]),
});

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);

    const [snapshots, trashItems, dsrList, restoreReqs, tenantEvents] = await Promise.all([
      db
        .select({
          id: dataSnapshots.id,
          type: dataSnapshots.type,
          sizeBytes: dataSnapshots.sizeBytes,
          eventCount: dataSnapshots.eventCount,
          registrationCount: dataSnapshots.registrationCount,
          createdAt: dataSnapshots.createdAt,
        })
        .from(dataSnapshots)
        .where(eq(dataSnapshots.tenantId, ctx.tenantId))
        .orderBy(desc(dataSnapshots.createdAt))
        .limit(10),
      listTrashItems({ tenantId: ctx.tenantId }),
      listDataSubjectRequests({ tenantId: ctx.tenantId }),
      listRestoreRequests({ tenantId: ctx.tenantId }),
      db
        .select({ id: events.id, title: events.name })
        .from(events)
        .where(eq(events.tenantId, ctx.tenantId))
        .orderBy(desc(events.createdAt))
        .limit(50),
    ]);

    return NextResponse.json({
      data: {
        tenantId: ctx.tenantId,
        latestSnapshot: snapshots[0] ?? null,
        snapshots,
        trashItems,
        dataSubjectRequests: dsrList,
        restoreRequests: restoreReqs,
        events: tenantEvents,
      },
    });
  } catch (error: any) {
    const status = error?.statusCode || 500;
    return NextResponse.json(
      { error: { code: error?.code || "INTERNAL_SERVER_ERROR", message: error?.message || "Không thể tải dữ liệu của tôi" } },
      { status }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);
    const body = await request.json().catch(() => ({}));
    const parsed = RestoreTrashSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Dữ liệu khôi phục không hợp lệ" } },
        { status: 400 }
      );
    }

    const restored = await restoreTrashItem({
      id: parsed.data.id,
      itemType: parsed.data.itemType,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      scopedTenantId: ctx.tenantId,
      ip: getClientIp(request),
    });

    return NextResponse.json({ data: restored });
  } catch (error: any) {
    const status = error?.statusCode || 500;
    return NextResponse.json(
      { error: { code: error?.code || "INTERNAL_SERVER_ERROR", message: error?.message || "Không thể khôi phục mục đã xóa" } },
      { status }
    );
  }
}
