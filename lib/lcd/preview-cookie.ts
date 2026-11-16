import { createHash, createHmac, timingSafeEqual } from "crypto";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";

export const LCD_PREVIEW_COOKIE_NAME = "picity_lcd_preview";
const LCD_PREVIEW_MAX_AGE_SECONDS = 12 * 60 * 60; // 12 hours

interface LcdPreviewPayload {
  eventId: string;
  fp: string;
  exp: number;
}

function getPreviewSecret(): string {
  return (
    process.env.LCD_PREVIEW_SECRET ||
    process.env.SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "picity-lcd-preview-fallback-key"
  );
}

/**
 * Computes a short non-secret fingerprint bound to the event's active LCD token state.
 * Rotating or revoking the LCD token changes this fingerprint and invalidates preview cookies.
 */
export function computeLcdConfigFingerprint(lcdConfig: Record<string, any> | null | undefined): string {
  const cfg = lcdConfig && typeof lcdConfig === "object" ? lcdConfig : {};
  const source = String(cfg.tokenHash || cfg.token || cfg.tokenRotatedAt || "unissued");
  return createHash("sha256").update(source).digest("hex").slice(0, 16);
}

/**
 * Signs an HttpOnly preview cookie payload for `/lcd/[eventId]` without exposing the LCD token.
 */
export function signLcdPreviewToken(
  eventId: string,
  lcdConfig: Record<string, any> | null | undefined,
  ttlSeconds = LCD_PREVIEW_MAX_AGE_SECONDS
): string {
  const payload: LcdPreviewPayload = {
    eventId,
    fp: computeLcdConfigFingerprint(lcdConfig),
    exp: Date.now() + ttlSeconds * 1000,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = createHmac("sha256", getPreviewSecret())
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

export function verifyLcdPreviewSignature(rawCookie: string | undefined, eventId: string): LcdPreviewPayload | null {
  if (!rawCookie || !eventId) return null;
  const parts = rawCookie.split(".");
  if (parts.length !== 2) return null;

  const [encodedPayload, incomingSig] = parts;
  if (!encodedPayload || !incomingSig) return null;

  const expectedSig = createHmac("sha256", getPreviewSecret())
    .update(encodedPayload)
    .digest("base64url");

  try {
    const bufA = Buffer.from(incomingSig, "utf8");
    const bufB = Buffer.from(expectedSig, "utf8");
    if (bufA.length !== bufB.length || !timingSafeEqual(bufA, bufB)) {
      return null;
    }

    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as Partial<LcdPreviewPayload>;

    if (
      parsed.eventId !== eventId ||
      typeof parsed.fp !== "string" ||
      typeof parsed.exp !== "number" ||
      Date.now() > parsed.exp
    ) {
      return null;
    }

    return {
      eventId: parsed.eventId,
      fp: parsed.fp,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

/**
 * Validates an LCD preview cookie against current event DB state.
 * Fails immediately if the event was deleted/cancelled, the token was revoked, or rotated.
 */
export async function validateLcdPreviewCookie(
  request: NextRequest,
  eventId: string
): Promise<{ valid: boolean; event?: any }> {
  const rawCookie = request.cookies.get(LCD_PREVIEW_COOKIE_NAME)?.value;
  const verified = verifyLcdPreviewSignature(rawCookie, eventId);
  if (!verified) return { valid: false };

  const [event] = await db
    .select()
    .from(schema.events)
    .where(eq(schema.events.id, eventId))
    .limit(1);

  if (!event || event.status === "DELETED" || event.status === "CANCELLED") {
    return { valid: false };
  }

  const lcdConfig = (event.lcdConfig as Record<string, any>) || {};
  if (lcdConfig.tokenRevokedAt) {
    return { valid: false, event };
  }
  if (lcdConfig.tokenExpiresAt) {
    const expMs = Date.parse(String(lcdConfig.tokenExpiresAt));
    if (!Number.isNaN(expMs) && Date.now() > expMs) {
      return { valid: false, event };
    }
  }

  const expectedFp = computeLcdConfigFingerprint(lcdConfig);
  if (verified.fp !== expectedFp) {
    return { valid: false, event };
  }

  return { valid: true, event };
}
