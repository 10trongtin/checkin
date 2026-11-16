import { NextRequest, NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import {
  getAdminContext,
  requireEventAccess,
  requireRole,
} from "@/lib/auth/context";
import {
  LCD_PREVIEW_COOKIE_NAME,
  signLcdPreviewToken,
} from "@/lib/lcd/preview-cookie";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/events/[id]/lcd-open (§10.2)
 * Opens the real `/lcd/[id]` display in a new browser tab for authorized event staff
 * via a short-lived HttpOnly signed cookie.
 * Does NOT issue, rotate, revoke, or expose any LCD TV token in URLs or DOM.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN", "EVENT_MANAGER", "VIEWER", "RECEPTIONIST"]);
    await requireEventAccess(ctx, id, ["ADMIN", "EVENT_MANAGER", "VIEWER", "RECEPTIONIST"]);

    const [event] = await db
      .select({
        id: schema.events.id,
        status: schema.events.status,
        lcdConfig: schema.events.lcdConfig,
      })
      .from(schema.events)
      .where(
        and(
          eq(schema.events.id, id),
          eq(schema.events.tenantId, ctx.tenantId),
          ne(schema.events.status, "DELETED")
        )
      )
      .limit(1);

    if (!event) {
      return NextResponse.json(
        { error: { code: "EVENT_NOT_FOUND", message: "Sự kiện không tồn tại" } },
        { status: 404 }
      );
    }

    const lcdConfig =
      event.lcdConfig && typeof event.lcdConfig === "object"
        ? (event.lcdConfig as Record<string, any>)
        : {};

    const redirectUrl = new URL(`/lcd/${event.id}`, request.url);
    const response = NextResponse.redirect(redirectUrl, { status: 302 });

    // If an admin explicitly disconnected the LCD screen, do not issue a preview cookie;
    // `/lcd/[id]` will display the disconnected token notice as expected.
    if (!lcdConfig.tokenRevokedAt) {
      const signed = signLcdPreviewToken(event.id, lcdConfig);
      response.cookies.set(LCD_PREVIEW_COOKIE_NAME, signed, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 12 * 60 * 60,
      });
    }

    return response;
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "LCD_OPEN_FAILED",
          message: error.message || "Không mở được màn hình chào LCD",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
