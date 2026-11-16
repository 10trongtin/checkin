import { NextRequest, NextResponse } from "next/server";
import { getAdminContext, requireEventAccess, requireRole } from "@/lib/auth/context";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and, asc, sql } from "drizzle-orm";

/**
 * Agencies & Agency Quotas Management per Event (§25.5, §10.3)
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

    const items = await db
      .select()
      .from(schema.agencies)
      .where(
        and(
          eq(schema.agencies.tenantId, ctx.tenantId),
          eq(schema.agencies.eventId, id)
        )
      )
      .orderBy(asc(schema.agencies.sortOrder), asc(schema.agencies.createdAt));

    return NextResponse.json({ agencies: items });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi lấy danh sách Sàn",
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
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Tên Sàn là bắt buộc" } },
        { status: 422 }
      );
    }

    const quota =
      body.quota !== undefined && body.quota !== null && body.quota !== ""
        ? Number(body.quota)
        : null;
    if (quota !== null && (!Number.isInteger(quota) || quota < 0)) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Hạn mức Sàn phải là số nguyên không âm" } },
        { status: 422 }
      );
    }

    const [created] = await db
      .insert(schema.agencies)
      .values({
        tenantId: ctx.tenantId,
        eventId: id,
        name,
        quota,
        sortOrder: Number(body.sortOrder || 0),
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
      })
      .returning();

    return NextResponse.json({ agency: created }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi tạo Sàn mới",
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
    if (!body.agencyId) {
      return NextResponse.json(
        { error: { code: "AGENCY_ID_REQUIRED", message: "ID Sàn là bắt buộc" } },
        { status: 422 }
      );
    }

    // Prevent deactivating last active agency
    if (body.isActive === false) {
      const [activeCount] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.agencies)
        .where(
          and(
            eq(schema.agencies.tenantId, ctx.tenantId),
            eq(schema.agencies.eventId, id),
            eq(schema.agencies.isActive, true)
          )
        );
      if (Number(activeCount?.count || 0) <= 1) {
        return NextResponse.json(
          { error: { code: "LAST_AGENCY", message: "Sự kiện phải giữ ít nhất 1 Sàn hoạt động" } },
          { status: 422 }
        );
      }
    }

    const patch: Record<string, any> = { updatedAt: new Date().toISOString() };
    if (body.name !== undefined) {
      const cleanName = String(body.name).trim();
      if (!cleanName) {
        return NextResponse.json(
          { error: { code: "VALIDATION_ERROR", message: "Tên Sàn không được để trống" } },
          { status: 422 }
        );
      }
      patch.name = cleanName;
    }
    if (body.quota !== undefined) {
      if (body.quota === null || body.quota === "") {
        patch.quota = null;
      } else {
        const q = Number(body.quota);
        if (!Number.isInteger(q) || q < 0) {
          return NextResponse.json(
            { error: { code: "VALIDATION_ERROR", message: "Hạn mức Sàn phải là số nguyên không âm" } },
            { status: 422 }
          );
        }
        patch.quota = q;
      }
    }
    if (body.sortOrder !== undefined) patch.sortOrder = Number(body.sortOrder);
    if (body.isActive !== undefined) patch.isActive = Boolean(body.isActive);

    const [updated] = await db
      .update(schema.agencies)
      .set(patch)
      .where(
        and(
          eq(schema.agencies.id, body.agencyId),
          eq(schema.agencies.tenantId, ctx.tenantId),
          eq(schema.agencies.eventId, id)
        )
      )
      .returning();

    if (!updated) {
      return NextResponse.json(
        { error: { code: "AGENCY_NOT_FOUND", message: "Không tìm thấy Sàn" } },
        { status: 404 }
      );
    }

    return NextResponse.json({ agency: updated });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi cập nhật Sàn",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}

/**
 * Xoá Sàn khỏi sự kiện (§9.3 API #37, §25.5):
 * - Nếu đã có đăng ký hoặc danh sách mời dùng Sàn đó -> KHÔNG xoá cứng, chuyển isActive = false.
 * - Nếu chưa từng dùng -> xoá bản ghi. Không cho tắt/xoá Sàn hoạt động cuối cùng.
 */
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER"]);
    await requireEventAccess(ctx, id, ["ADMIN", "EVENT_MANAGER"]);

    let agencyId = request.nextUrl.searchParams.get("agencyId") || "";
    if (!agencyId) {
      const body = await request.json().catch(() => ({}));
      agencyId = typeof body.agencyId === "string" ? body.agencyId : "";
    }
    if (!agencyId) {
      return NextResponse.json(
        { error: { code: "AGENCY_ID_REQUIRED", message: "ID Sàn là bắt buộc" } },
        { status: 422 }
      );
    }

    const [existing] = await db
      .select()
      .from(schema.agencies)
      .where(
        and(
          eq(schema.agencies.id, agencyId),
          eq(schema.agencies.tenantId, ctx.tenantId),
          eq(schema.agencies.eventId, id)
        )
      )
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: { code: "AGENCY_NOT_FOUND", message: "Không tìm thấy Sàn" } },
        { status: 404 }
      );
    }

    if (existing.isActive) {
      const [activeCount] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.agencies)
        .where(
          and(
            eq(schema.agencies.tenantId, ctx.tenantId),
            eq(schema.agencies.eventId, id),
            eq(schema.agencies.isActive, true)
          )
        );
      if (Number(activeCount?.count || 0) <= 1) {
        return NextResponse.json(
          { error: { code: "LAST_AGENCY", message: "Sự kiện phải giữ ít nhất 1 Sàn hoạt động" } },
          { status: 422 }
        );
      }
    }

    const [[regRef], [invRef]] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.registrations)
        .where(
          and(
            eq(schema.registrations.tenantId, ctx.tenantId),
            eq(schema.registrations.eventId, id),
            eq(schema.registrations.agencyId, agencyId)
          )
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.inviteListEntries)
        .where(
          and(
            eq(schema.inviteListEntries.tenantId, ctx.tenantId),
            eq(schema.inviteListEntries.eventId, id),
            eq(schema.inviteListEntries.agencyId, agencyId)
          )
        ),
    ]);

    const hasReferences =
      Number(regRef?.count || 0) > 0 || Number(invRef?.count || 0) > 0;

    if (hasReferences) {
      const [deactivated] = await db
        .update(schema.agencies)
        .set({ isActive: false, updatedAt: new Date().toISOString() })
        .where(
          and(
            eq(schema.agencies.id, agencyId),
            eq(schema.agencies.tenantId, ctx.tenantId),
            eq(schema.agencies.eventId, id)
          )
        )
        .returning();

      return NextResponse.json({
        agency: deactivated,
        deleted: false,
        deactivated: true,
      });
    }

    await db
      .delete(schema.agencies)
      .where(
        and(
          eq(schema.agencies.id, agencyId),
          eq(schema.agencies.tenantId, ctx.tenantId),
          eq(schema.agencies.eventId, id)
        )
      );

    return NextResponse.json({
      agencyId,
      deleted: true,
      deactivated: false,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi xoá Sàn",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
