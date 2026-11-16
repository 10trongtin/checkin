import crypto from "crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getSystemSettings } from "@/lib/super/system-settings";

export type AuthTokenPurpose = "INVITE" | "PASSWORD_RESET" | "EMAIL_CHANGE";

export interface IssuedAuthToken {
  id: string;
  rawToken: string;
  expiresAt: string;
}

export interface ConsumedAuthToken {
  id: string;
  userId: string;
  purpose: AuthTokenPurpose;
  targetEmail: string | null;
  expiresAt: string;
  usedAt: string | null;
}

/**
 * Computes deterministic SHA-256 hex digest for storing one-time tokens safely.
 */
export function hashAuthToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken, "utf8").digest("hex");
}

/**
 * Resolves default TTL (hours) per token purpose from system security settings (§10.6, §11.1, §11.2).
 */
export async function resolveTokenTtlHours(
  purpose: AuthTokenPurpose,
  overrideHours?: number
): Promise<number> {
  if (typeof overrideHours === "number" && overrideHours > 0) {
    return overrideHours;
  }

  const settings = await getSystemSettings();
  if (purpose === "INVITE") {
    return settings.security.inviteExpiryHours || 48;
  }
  if (purpose === "PASSWORD_RESET") {
    return settings.security.resetPasswordExpiryHours || 1;
  }
  return 24;
}

/**
 * Issues a single-use auth token and optionally revokes prior active tokens of the same purpose
 * ("link mới hết hạn 48h, link cũ vô hiệu ngay" — §11.1, §17.8).
 */
export async function issueAuthToken(params: {
  userId: string;
  purpose: AuthTokenPurpose;
  ttlHours?: number;
  targetEmail?: string | null;
  createdBy?: string | null;
  revokePrevious?: boolean;
}): Promise<IssuedAuthToken> {
  const ttlHours = await resolveTokenTtlHours(params.purpose, params.ttlHours);
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashAuthToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlHours * 60 * 60 * 1000).toISOString();

  if (params.revokePrevious !== false) {
    await db
      .update(schema.authTokens)
      .set({ revokedAt: now.toISOString() })
      .where(
        and(
          eq(schema.authTokens.userId, params.userId),
          eq(schema.authTokens.purpose, params.purpose),
          isNull(schema.authTokens.usedAt),
          isNull(schema.authTokens.revokedAt)
        )
      );
  }

  const [created] = await db
    .insert(schema.authTokens)
    .values({
      userId: params.userId,
      purpose: params.purpose,
      tokenHash,
      targetEmail: params.targetEmail ? params.targetEmail.trim().toLowerCase() : null,
      expiresAt,
      createdBy: params.createdBy ?? null,
    })
    .returning({
      id: schema.authTokens.id,
      expiresAt: schema.authTokens.expiresAt,
    });

  return {
    id: created.id,
    rawToken,
    expiresAt: created.expiresAt,
  };
}

/**
 * Revokes all active unused tokens for a user and purpose (without issuing a replacement).
 */
export async function revokeActiveUserTokens(
  userId: string,
  purpose?: AuthTokenPurpose
): Promise<void> {
  const conditions = [
    eq(schema.authTokens.userId, userId),
    isNull(schema.authTokens.usedAt),
    isNull(schema.authTokens.revokedAt),
  ];
  if (purpose) {
    conditions.push(eq(schema.authTokens.purpose, purpose));
  }

  await db
    .update(schema.authTokens)
    .set({ revokedAt: new Date().toISOString() })
    .where(and(...conditions));
}

/**
 * Atomically verifies and marks a single-use token as consumed (§11.2).
 * Returns null if token does not exist, was already used/revoked, or expired.
 */
export async function verifyAndConsumeAuthToken(
  rawToken: string,
  expectedPurpose: AuthTokenPurpose
): Promise<ConsumedAuthToken | null> {
  const trimmed = rawToken?.trim();
  if (!trimmed) return null;

  const tokenHash = hashAuthToken(trimmed);
  const nowIso = new Date().toISOString();

  const [consumed] = await db
    .update(schema.authTokens)
    .set({ usedAt: nowIso })
    .where(
      and(
        eq(schema.authTokens.tokenHash, tokenHash),
        eq(schema.authTokens.purpose, expectedPurpose),
        isNull(schema.authTokens.usedAt),
        isNull(schema.authTokens.revokedAt),
        gt(schema.authTokens.expiresAt, nowIso)
      )
    )
    .returning({
      id: schema.authTokens.id,
      userId: schema.authTokens.userId,
      purpose: schema.authTokens.purpose,
      targetEmail: schema.authTokens.targetEmail,
      expiresAt: schema.authTokens.expiresAt,
      usedAt: schema.authTokens.usedAt,
    });

  return consumed ?? null;
}
