import crypto from "crypto";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { escapeHtml } from "@/lib/email/composer";
import { resolveEmailSettings, sendEmailWithProvider } from "@/lib/email/service";
import { getPrimaryAdminBaseUrl } from "@/lib/saas/config";
import { getSystemSettings } from "@/lib/super/system-settings";
import { getSupabaseServiceClient } from "@/lib/auth/supabase";
import { issueAuthToken } from "@/lib/auth/tokens";

export interface ProvisionInviteEmailResult {
  sent: boolean;
  inviteState: "PENDING" | "FAILED";
  expiresAt: string;
  mode: "SYSTEM_EMAIL" | "MISSING_SERVICE_ROLE_KEY" | "EMAIL_SEND_FAILED";
  message: string;
}

/**
 * Ensures a Supabase Auth user exists for the internal app user when `SUPABASE_SERVICE_ROLE_KEY`
 * is available. Never creates real Supabase Auth rows during unit/integration tests unless forced.
 */
export async function ensureSupabaseAuthUser(params: {
  userId: string;
  email: string;
  name: string;
  existingAuthUserId?: string | null;
  forceRealSupabase?: boolean;
}): Promise<{ ok: boolean; authUserId: string | null; errorMessage?: string }> {
  if (params.existingAuthUserId) {
    return { ok: true, authUserId: params.existingAuthUserId };
  }

  const supabaseAdmin = getSupabaseServiceClient();
  if (!supabaseAdmin) {
    return {
      ok: false,
      authUserId: null,
      errorMessage:
        "Thiếu SUPABASE_SERVICE_ROLE_KEY nên chưa khởi tạo được tài khoản xác thực.",
    };
  }

  // Avoid polluting live Supabase Auth during automated Vitest suites; keep authUserId null to respect users_authUserId_fkey
  if (process.env.NODE_ENV === "test" && !params.forceRealSupabase) {
    return { ok: true, authUserId: params.existingAuthUserId ?? null };
  }

  try {
    const randomTempPassword = crypto.randomBytes(24).toString("base64url") + "Aa1!";
    const createRes = await supabaseAdmin.auth.admin.createUser({
      email: params.email.trim().toLowerCase(),
      password: randomTempPassword,
      email_confirm: true,
      user_metadata: { name: params.name },
    });

    if (createRes.error || !createRes.data?.user?.id) {
      return {
        ok: false,
        authUserId: null,
        errorMessage:
          createRes.error?.message || "Không thể khởi tạo tài khoản trên Supabase Auth.",
      };
    }

    const authUserId = createRes.data.user.id;
    await db
      .update(schema.users)
      .set({ authUserId })
      .where(eq(schema.users.id, params.userId));

    return { ok: true, authUserId };
  } catch (err: any) {
    return {
      ok: false,
      authUserId: null,
      errorMessage: err?.message || "Lỗi kết nối Supabase Auth Admin.",
    };
  }
}

/**
 * Updates password in Supabase Auth Admin for an internal user (§11.2, §12.3).
 */
export async function updateSupabaseAuthPassword(params: {
  authUserId: string | null;
  email: string;
  name: string;
  userId: string;
  newPassword: string;
  forceRealSupabase?: boolean;
}): Promise<{ ok: boolean; authUserId: string | null; errorMessage?: string }> {
  const supabaseAdmin = getSupabaseServiceClient();
  if (!supabaseAdmin) {
    return {
      ok: false,
      authUserId: params.authUserId,
      errorMessage: "Hệ thống chưa cấu hình SUPABASE_SERVICE_ROLE_KEY để cập nhật mật khẩu.",
    };
  }

  if (process.env.NODE_ENV === "test" && !params.forceRealSupabase) {
    return { ok: true, authUserId: params.authUserId ?? null };
  }

  try {
    if (!params.authUserId) {
      const created = await ensureSupabaseAuthUser({
        userId: params.userId,
        email: params.email,
        name: params.name,
      });
      if (!created.ok || !created.authUserId) {
        return created;
      }
      params.authUserId = created.authUserId;
    }

    const res = await supabaseAdmin.auth.admin.updateUserById(params.authUserId, {
      password: params.newPassword,
      email_confirm: true,
    });
    if (res.error) {
      return {
        ok: false,
        authUserId: params.authUserId,
        errorMessage: res.error.message || "Không thể cập nhật mật khẩu trên Supabase Auth.",
      };
    }

    return { ok: true, authUserId: params.authUserId };
  } catch (err: any) {
    return {
      ok: false,
      authUserId: params.authUserId,
      errorMessage: err?.message || "Lỗi cập nhật mật khẩu trên Supabase Auth.",
    };
  }
}

/**
 * Issues a 48h single-use invite token (revoking prior invite links) and sends the
 * onboarding email via scope = SYSTEM settings (§8, §11.1, §17.8).
 * Never fakes success when SUPABASE_SERVICE_ROLE_KEY is missing or SMTP fails.
 */
export async function sendUserInviteEmail(params: {
  userId: string;
  name: string;
  email: string;
  authUserId?: string | null;
  tenantName?: string | null;
  actorUserId?: string | null;
}): Promise<ProvisionInviteEmailResult> {
  const settings = await getSystemSettings();
  const ttlHours = settings.security.inviteExpiryHours || 48;

  const token = await issueAuthToken({
    userId: params.userId,
    purpose: "INVITE",
    ttlHours,
    createdBy: params.actorUserId ?? null,
    revokePrevious: true,
  });

  const authProvision = await ensureSupabaseAuthUser({
    userId: params.userId,
    email: params.email,
    name: params.name,
    existingAuthUserId: params.authUserId,
  });

  if (!authProvision.ok) {
    await db
      .update(schema.users)
      .set({
        inviteState: "FAILED",
        inviteExpiresAt: token.expiresAt,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(schema.users.id, params.userId));

    return {
      sent: false,
      inviteState: "FAILED",
      expiresAt: token.expiresAt,
      mode: "MISSING_SERVICE_ROLE_KEY",
      message:
        authProvision.errorMessage ||
        "Chưa cấu hình SUPABASE_SERVICE_ROLE_KEY để cấp link kích hoạt.",
    };
  }

  const adminBase = getPrimaryAdminBaseUrl();
  const actionUrl = `${adminBase}/reset-password?token=${encodeURIComponent(token.rawToken)}&mode=invite`;

  const sysEmail = await resolveEmailSettings(null);
  const templates = (settings.systemEmailTemplates || {}) as Record<string, any>;
  const customSubject =
    typeof templates.inviteSubject === "string" && templates.inviteSubject.trim()
      ? templates.inviteSubject.trim()
      : null;
  const customIntro =
    typeof templates.inviteIntro === "string" && templates.inviteIntro.trim()
      ? templates.inviteIntro.trim()
      : null;

  const orgLabel = params.tenantName?.trim() || "hệ thống Picity Check-in";
  const subject = customSubject
    ? customSubject.replace(/\{\{tenantName\}\}/g, orgLabel)
    : `Kích hoạt tài khoản — ${orgLabel}`;

  const introText = customIntro
    ? escapeHtml(customIntro.replace(/\{\{tenantName\}\}/g, orgLabel))
    : `Tài khoản của bạn tại <strong>${escapeHtml(orgLabel)}</strong> đã được khởi tạo. Vui lòng bấm nút bên dưới để đặt mật khẩu (liên kết chỉ dùng 1 lần và có hiệu lực trong ${ttlHours} giờ):`;

  const html = `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a">
    <h2 style="color:#0A2969;margin-top:0">Kích hoạt tài khoản quản trị</h2>
    <p>Xin chào <strong>${escapeHtml(params.name)}</strong>,</p>
    <p>${introText}</p>
    <p style="margin:24px 0"><a href="${escapeHtml(actionUrl)}" style="background:#0A2969;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">Đặt mật khẩu và đăng nhập</a></p>
    <p style="font-size:12px;color:#64748b">Nếu nút không bấm được, mở liên kết: ${escapeHtml(actionUrl)}</p>
    <p style="font-size:12px;color:#64748b">Nếu bạn không yêu cầu tài khoản này, vui lòng bỏ qua email.</p>
  </div>`;

  const text = `Xin chào ${params.name}. Đặt mật khẩu cho ${orgLabel} (hết hạn sau ${ttlHours} giờ): ${actionUrl}`;

  const sentRes = await sendEmailWithProvider(
    {
      to: params.email,
      fromName: sysEmail.fromName,
      fromEmail: sysEmail.fromEmail,
      replyTo: sysEmail.replyTo || undefined,
      subject,
      html,
      text,
    },
    sysEmail
  );

  if (!sentRes.success) {
    await db
      .update(schema.users)
      .set({
        inviteState: "FAILED",
        inviteExpiresAt: token.expiresAt,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(schema.users.id, params.userId));

    return {
      sent: false,
      inviteState: "FAILED",
      expiresAt: token.expiresAt,
      mode: "EMAIL_SEND_FAILED",
      message:
        sentRes.errorMessage || "Không gửi được email mời đặt mật khẩu qua cấu hình hệ thống.",
    };
  }

  await db
    .update(schema.users)
    .set({
      inviteState: "PENDING",
      inviteExpiresAt: token.expiresAt,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(schema.users.id, params.userId));

  return {
    sent: true,
    inviteState: "PENDING",
    expiresAt: token.expiresAt,
    mode: "SYSTEM_EMAIL",
    message: `Đã gửi email mời đặt mật khẩu (hiệu lực ${ttlHours} giờ).`,
  };
}

/**
 * Issues a 1-hour single-use password reset token and sends the reset link via SYSTEM email (§11.2, §12.3).
 */
export async function sendPasswordResetEmail(params: {
  userId: string;
  name: string;
  email: string;
  actorUserId?: string | null;
}): Promise<{ sent: boolean; expiresAt: string; message: string }> {
  const settings = await getSystemSettings();
  const ttlHours = settings.security.resetPasswordExpiryHours || 1;

  const token = await issueAuthToken({
    userId: params.userId,
    purpose: "PASSWORD_RESET",
    ttlHours,
    createdBy: params.actorUserId ?? null,
    revokePrevious: true,
  });

  const adminBase = getPrimaryAdminBaseUrl();
  const actionUrl = `${adminBase}/reset-password?token=${encodeURIComponent(token.rawToken)}&mode=reset`;

  const sysEmail = await resolveEmailSettings(null);
  const templates = (settings.systemEmailTemplates || {}) as Record<string, any>;
  const customSubject =
    typeof templates.resetPasswordSubject === "string" && templates.resetPasswordSubject.trim()
      ? templates.resetPasswordSubject.trim()
      : null;

  const subject = customSubject || "Đặt lại mật khẩu tài khoản Picity Check-in";
  const html = `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a">
    <h2 style="color:#0A2969;margin-top:0">Đặt lại mật khẩu</h2>
    <p>Xin chào <strong>${escapeHtml(params.name)}</strong>,</p>
    <p>Hệ thống vừa nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn. Liên kết dưới đây chỉ dùng 1 lần và có hiệu lực trong <strong>${ttlHours} giờ</strong>:</p>
    <p style="margin:24px 0"><a href="${escapeHtml(actionUrl)}" style="background:#0A2969;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">Đặt lại mật khẩu</a></p>
    <p style="font-size:12px;color:#64748b">Nếu nút không bấm được, mở liên kết: ${escapeHtml(actionUrl)}</p>
    <p style="font-size:12px;color:#64748b">Nếu bạn không yêu cầu đặt lại mật khẩu, vui lòng bỏ qua email này.</p>
  </div>`;
  const text = `Đặt lại mật khẩu (hiệu lực ${ttlHours} giờ, dùng 1 lần): ${actionUrl}`;

  const sentRes = await sendEmailWithProvider(
    {
      to: params.email,
      fromName: sysEmail.fromName,
      fromEmail: sysEmail.fromEmail,
      replyTo: sysEmail.replyTo || undefined,
      subject,
      html,
      text,
    },
    sysEmail
  );

  return {
    sent: sentRes.success,
    expiresAt: token.expiresAt,
    message: sentRes.success
      ? "Đã gửi email đặt lại mật khẩu."
      : sentRes.errorMessage || "Không gửi được email đặt lại mật khẩu.",
  };
}

/**
 * Issues a 24h verification email to `targetEmail` before Admin-initiated email change applies (§11.1).
 */
export async function sendEmailChangeVerification(params: {
  userId: string;
  name: string;
  targetEmail: string;
  actorUserId: string;
}): Promise<{ sent: boolean; expiresAt: string; message: string }> {
  const token = await issueAuthToken({
    userId: params.userId,
    purpose: "EMAIL_CHANGE",
    ttlHours: 24,
    targetEmail: params.targetEmail,
    createdBy: params.actorUserId,
    revokePrevious: true,
  });

  const adminBase = getPrimaryAdminBaseUrl();
  const actionUrl = `${adminBase}/verify-email?token=${encodeURIComponent(token.rawToken)}`;
  const sysEmail = await resolveEmailSettings(null);

  const subject = "Xác minh địa chỉ email đăng nhập mới — Picity Check-in";
  const html = `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a">
    <h2 style="color:#0A2969;margin-top:0">Xác minh email mới</h2>
    <p>Xin chào <strong>${escapeHtml(params.name)}</strong>,</p>
    <p>Quản trị viên đã yêu cầu đổi email đăng nhập của bạn sang <strong>${escapeHtml(params.targetEmail)}</strong>. Vui lòng xác minh trong vòng 24 giờ để hoàn tất (email cũ vẫn hoạt động cho tới khi bạn xác minh xong):</p>
    <p style="margin:24px 0"><a href="${escapeHtml(actionUrl)}" style="background:#0A2969;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">Xác minh email mới</a></p>
  </div>`;
  const text = `Xác minh email mới ${params.targetEmail} tại: ${actionUrl}`;

  const sentRes = await sendEmailWithProvider(
    {
      to: params.targetEmail,
      fromName: sysEmail.fromName,
      fromEmail: sysEmail.fromEmail,
      replyTo: sysEmail.replyTo || undefined,
      subject,
      html,
      text,
    },
    sysEmail
  );

  return {
    sent: sentRes.success,
    expiresAt: token.expiresAt,
    message: sentRes.success
      ? "Đã gửi email xác minh tới địa chỉ mới."
      : sentRes.errorMessage || "Không gửi được email xác minh.",
  };
}
