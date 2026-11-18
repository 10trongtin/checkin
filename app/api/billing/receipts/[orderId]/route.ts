import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getAdminContext, requireRole } from "@/lib/auth/context";
import { buildOrderReceiptPdfFromRecords } from "@/lib/billing/receipt";

/**
 * B2-10: GET /api/billing/receipts/[orderId] (§8, Appendix E.10)
 * Generates and downloads an official Vietnamese PDF receipt (Be Vietnam Pro TTF)
 * only when the order belongs to the caller's tenant and is PAID / PAID_MANUAL.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  try {
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER", "VIEWER"]);

    const { orderId } = await context.params;
    const [order] = await db
      .select()
      .from(schema.orders)
      .where(and(eq(schema.orders.id, orderId), eq(schema.orders.tenantId, ctx.tenantId)))
      .limit(1);

    if (!order) {
      return NextResponse.json(
        { error: { code: "ORDER_NOT_FOUND", message: "Không tìm thấy đơn hàng." } },
        { status: 404 }
      );
    }

    if (order.status !== "PAID" && order.status !== "PAID_MANUAL") {
      return NextResponse.json(
        {
          error: {
            code: "RECEIPT_NOT_AVAILABLE",
            message: "Biên nhận chỉ khả dụng cho đơn hàng đã hoàn tất thanh toán.",
          },
        },
        { status: 422 }
      );
    }

    const [[tenant], [latestPayment], [subRow], eventRow] = await Promise.all([
      db
        .select({
          name: schema.tenants.name,
          contactEmail: schema.tenants.contactEmail,
          planStartedAt: schema.tenants.planStartedAt,
          planExpiresAt: schema.tenants.planExpiresAt,
        })
        .from(schema.tenants)
        .where(eq(schema.tenants.id, ctx.tenantId))
        .limit(1),
      db
        .select({
          kind: schema.payments.kind,
          bankRef: schema.payments.bankRef,
          paidAt: schema.payments.paidAt,
        })
        .from(schema.payments)
        .where(eq(schema.payments.orderId, order.id))
        .orderBy(desc(schema.payments.paidAt))
        .limit(1),
      order.kind === "SUBSCRIPTION"
        ? db
            .select({
              startedAt: schema.subscriptions.startedAt,
              expiresAt: schema.subscriptions.expiresAt,
            })
            .from(schema.subscriptions)
            .where(eq(schema.subscriptions.orderId, order.id))
            .limit(1)
        : Promise.resolve([]),
      order.kind === "EVENT" && order.eventId
        ? db
            .select({ name: schema.events.name })
            .from(schema.events)
            .where(eq(schema.events.id, order.eventId))
            .limit(1)
        : Promise.resolve([]),
    ]);

    if (!tenant) {
      return NextResponse.json(
        { error: { code: "TENANT_NOT_FOUND", message: "Không tìm thấy tổ chức." } },
        { status: 404 }
      );
    }

    const receipt = await buildOrderReceiptPdfFromRecords({
      order,
      tenant,
      eventName: eventRow[0]?.name || null,
      latestPayment: latestPayment || null,
      subscription: subRow || null,
      toEmail: tenant.contactEmail,
    });

    return new NextResponse(new Uint8Array(receipt.buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${receipt.filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Không thể xuất biên nhận PDF.",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
