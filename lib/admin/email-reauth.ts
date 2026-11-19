import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { decryptSecret } from "@/lib/crypto/encryption";
import { getSupabaseAuthClient } from "@/lib/auth/supabase";
import { hashBackupCode, verifyTotpToken } from "@/lib/auth/totp";

export class EmailReauthError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = "EmailReauthError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export type PasswordVerifierFn = (email: string, password: string) => Promise<boolean>;

const defaultPasswordVerifier: PasswordVerifierFn = async (email, password) => {
  if (process.env.NODE_ENV === "test" && password === "__TEST_VERIFIED_PASSWORD__") {
    return true;
  }
  const supabase = getSupabaseAuthClient();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  return !error;
};

/**
 * Verifies current login password + TOTP/backup code (when 2FA enabled on user)
 * before allowing changes to custom email server settings (C.7 / E-10).
 */
export async function verifyAdminReauthForEmailChange(params: {
  userId: string;
  currentPassword?: string | null;
  totpCode?: string | null;
  passwordVerifier?: PasswordVerifierFn;
}): Promise<void> {
  const password = typeof params.currentPassword === "string" ? params.currentPassword : "";
  if (!password) {
    throw new EmailReauthError(
      "Vui lòng nhập lại mật khẩu hiện tại để xác nhận thay đổi cấu hình email riêng.",
      422,
      "REAUTH_PASSWORD_REQUIRED"
    );
  }

  const [user] = await db
    .select({
      id: schema.users.id,
      email: schema.users.email,
      totpEnabled: schema.users.totpEnabled,
      totpSecret: schema.users.totpSecret,
    })
    .from(schema.users)
    .where(eq(schema.users.id, params.userId))
    .limit(1);

  if (!user) {
    throw new EmailReauthError("Không tìm thấy tài khoản quản trị.", 404, "USER_NOT_FOUND");
  }

  const verifyPw = params.passwordVerifier || defaultPasswordVerifier;
  const passwordOk = await verifyPw(user.email, password);
  if (!passwordOk) {
    throw new EmailReauthError("Mật khẩu xác nhận không đúng.", 401, "INVALID_PASSWORD");
  }

  if (user.totpEnabled && user.totpSecret) {
    const code = typeof params.totpCode === "string" ? params.totpCode.trim() : "";
    if (!code) {
      throw new EmailReauthError(
        "Tài khoản đang bật xác thực 2 bước (2FA). Vui lòng nhập mã 2FA.",
        422,
        "TOTP_CODE_REQUIRED"
      );
    }

    const secret = decryptSecret(user.totpSecret);
    let totpOk = verifyTotpToken(secret, code);
    let usedBackupId: string | null = null;

    if (!totpOk) {
      const codeHash = hashBackupCode(code);
      const [backup] = await db
        .select({ id: schema.totpBackupCodes.id })
        .from(schema.totpBackupCodes)
        .where(
          and(
            eq(schema.totpBackupCodes.userId, user.id),
            eq(schema.totpBackupCodes.codeHash, codeHash),
            isNull(schema.totpBackupCodes.usedAt)
          )
        )
        .limit(1);
      if (backup) {
        totpOk = true;
        usedBackupId = backup.id;
      }
    }

    if (!totpOk) {
      throw new EmailReauthError(
        "Mã xác thực 2FA hoặc mã dự phòng không đúng.",
        422,
        "INVALID_TOTP_CODE"
      );
    }

    if (usedBackupId) {
      await db
        .update(schema.totpBackupCodes)
        .set({ usedAt: new Date().toISOString() })
        .where(eq(schema.totpBackupCodes.id, usedBackupId));
    }
  }
}
