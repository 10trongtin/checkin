import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { getSessionUser } from "@/lib/auth/context";
import { encryptSecret } from "@/lib/crypto/encryption";
import {
  buildOtpAuthUri,
  generateBackupCodes,
  generateOtpQrDataUrl,
  generateTotpSecret,
} from "@/lib/auth/totp";
import { logAudit } from "@/lib/audit/log";
import { getClientIp } from "@/lib/security/rate-limit";

/**
 * API #50: POST /api/auth/totp/setup (§28.4)
 * Generates an encrypted TOTP secret and 10 single-use hashed backup codes.
 * Backup codes & secret are returned ONLY during setup; never exposed again once enabled.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getSessionUser(request);

    const [user] = await db
      .select({
        id: schema.users.id,
        email: schema.users.email,
        tenantId: schema.users.tenantId,
        totpEnabled: schema.users.totpEnabled,
      })
      .from(schema.users)
      .where(eq(schema.users.id, session.userId))
      .limit(1);

    if (!user) {
      return NextResponse.json(
        { error: { code: "USER_NOT_FOUND", message: "Không tìm thấy tài khoản" } },
        { status: 404 }
      );
    }

    if (user.totpEnabled) {
      return NextResponse.json(
        {
          error: {
            code: "TOTP_ALREADY_ENABLED",
            message: "Xác thực 2 lớp (2FA) đã được bật. Vui lòng tắt trước khi tạo lại.",
          },
        },
        { status: 409 }
      );
    }

    const secret = generateTotpSecret();
    const encryptedSecret = encryptSecret(secret);
    const otpauthUri = buildOtpAuthUri(user.email, secret);
    const qrDataUrl = await generateOtpQrDataUrl(otpauthUri);
    const { plaintextCodes, hashes } = generateBackupCodes(10);
    const nowIso = new Date().toISOString();

    await db.transaction(async (tx) => {
      await tx
        .update(schema.users)
        .set({
          totpSecret: encryptedSecret,
          totpEnabled: false,
          updatedAt: nowIso,
        })
        .where(eq(schema.users.id, user.id));

      await tx
        .delete(schema.totpBackupCodes)
        .where(eq(schema.totpBackupCodes.userId, user.id));

      await tx.insert(schema.totpBackupCodes).values(
        hashes.map((codeHash) => ({
          userId: user.id,
          codeHash,
        }))
      );
    });

    await logAudit({
      tenantId: user.tenantId,
      actorUserId: user.id,
      action: "auth.totp.setup_initiated",
      entityType: "user",
      entityId: user.id,
      detail: { email: user.email },
      ip: getClientIp(request),
    });

    return NextResponse.json({
      qrDataUrl,
      otpauthUri,
      manualSecret: secret,
      backupCodes: plaintextCodes,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "INTERNAL_SERVER_ERROR",
          message: error.message || "Lỗi khởi tạo 2FA",
        },
      },
      { status: error.statusCode || 500 }
    );
  }
}
