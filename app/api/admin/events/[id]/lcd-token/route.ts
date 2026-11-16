import { NextRequest, NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import {
  getAdminContext,
  requireEventAccess,
  requireRole,
} from "@/lib/auth/context";
import { generateAndHashLcdToken } from "@/lib/lcd/service";
import { getEffectiveEventDomainInfo } from "@/lib/saas/domains";
import { logAudit } from "@/lib/audit/log";

/**
 * API #38 — Mã màn chào LCD (§9.3, §10.2):
 * - GET: xem trạng thái token hiện tại (BTC+ được xem trạng thái, không bao giờ trả hash hay token)
 * - POST: cấp mới hoặc xoay mã (Admin only); trả plain token ĐÚNG 1 LẦN, DB chỉ lưu SHA-256 hash; xoay ghi audit event.lcd_token.rotate
 * - DELETE: thu hồi token ngay (Admin only; LCD đang mở bị ngắt), ghi audit event.lcd_token.revoke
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

    const [event] = await db
      .select({
        id: schema.events.id,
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

    const lcd =
      event.lcdConfig && typeof event.lcdConfig === "object"
        ? (event.lcdConfig as Record<string, any>)
        : {};

    return NextResponse.json({
      hasToken: Boolean(lcd.tokenHash || lcd.token),
      rotatedAt: lcd.tokenRotatedAt || null,
      expiresAt: lcd.tokenExpiresAt || null,
      revokedAt: lcd.tokenRevokedAt || null,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Không tải được trạng thái mã màn chào LCD",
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
    requireRole(ctx, ["ADMIN"]);
    await requireEventAccess(ctx, id, ["ADMIN"]);

    const body = await request.json().catch(() => ({}));
    const requestedRotate = Boolean(body?.rotate);

    const [event] = await db
      .select({
        id: schema.events.id,
        slug: schema.events.slug,
        endsAt: schema.events.endsAt,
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

    const prevLcd =
      event.lcdConfig && typeof event.lcdConfig === "object"
        ? { ...(event.lcdConfig as Record<string, any>) }
        : {};
    const hadPreviousToken = Boolean(prevLcd.tokenHash || prevLcd.token);
    const isRotation = requestedRotate || hadPreviousToken;

    const { plainToken, tokenHash } = generateAndHashLcdToken();
    const now = new Date();
    const nowIso = now.toISOString();

    const eventEndMs = event.endsAt ? Date.parse(event.endsAt) : NaN;
    const fallbackExpMs = now.getTime() + 30 * 24 * 3600 * 1000;
    const expiresAt = new Date(
      Number.isFinite(eventEndMs)
        ? Math.max(eventEndMs + 7 * 24 * 3600 * 1000, now.getTime() + 24 * 3600 * 1000)
        : fallbackExpMs
    ).toISOString();

    delete prevLcd.token;
    const nextLcd = {
      ...prevLcd,
      tokenHash,
      tokenRotatedAt: nowIso,
      tokenExpiresAt: expiresAt,
      tokenRevokedAt: null,
    };

    await db
      .update(schema.events)
      .set({
        lcdConfig: nextLcd,
        updatedAt: nowIso,
      })
      .where(
        and(eq(schema.events.id, id), eq(schema.events.tenantId, ctx.tenantId))
      );

    await logAudit({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: isRotation ? "event.lcd_token.rotate" : "event.lcd_token.issue",
      entityType: "event",
      entityId: id,
      detail: {
        rotatedAt: nowIso,
        expiresAt,
        hadPreviousToken,
      },
    });

    const effectiveUrls = await getEffectiveEventDomainInfo(event.id, event.slug);
    const baseUrl = (effectiveUrls.baseUrl || "").replace(/\/+$/, "");
    const lcdUrl = `${baseUrl}/lcd/${event.id}?token=${encodeURIComponent(
      plainToken
    )}`;

    return NextResponse.json({
      lcdToken: plainToken,
      lcdUrl,
      expiresAt,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Không cấp được mã màn chào LCD",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getAdminContext(request);
    requireRole(ctx, ["ADMIN"]);
    await requireEventAccess(ctx, id, ["ADMIN"]);

    const [event] = await db
      .select({
        id: schema.events.id,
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

    const prevLcd =
      event.lcdConfig && typeof event.lcdConfig === "object"
        ? { ...(event.lcdConfig as Record<string, any>) }
        : {};
    const nowIso = new Date().toISOString();

    delete prevLcd.token;
    delete prevLcd.tokenHash;

    const nextLcd = {
      ...prevLcd,
      tokenRevokedAt: nowIso,
      tokenExpiresAt: null,
    };

    await db
      .update(schema.events)
      .set({
        lcdConfig: nextLcd,
        updatedAt: nowIso,
      })
      .where(
        and(eq(schema.events.id, id), eq(schema.events.tenantId, ctx.tenantId))
      );

    await logAudit({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      action: "event.lcd_token.revoke",
      entityType: "event",
      entityId: id,
      detail: { revokedAt: nowIso },
    });

    return NextResponse.json({
      ok: true,
      revoked: true,
      revokedAt: nowIso,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Không thu hồi được mã màn chào LCD",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
