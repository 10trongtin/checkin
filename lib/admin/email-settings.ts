import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { encryptSecret, decryptSecret } from "@/lib/crypto/encryption";
import { resolveEmailSettings, sendEmailWithProvider } from "@/lib/email/service";

export interface AdminEmailSettingsView {
  id: string;
  scope: string;
  providerType: string;
  level: 1 | 2;
  levelName: string;
  fromName: string;
  fromEmail: string;
  replyTo: string | null;
  smtpHost: string | null;
  smtpPort: number | null;
  smtpUser: string | null;
  hasSmtpPass: boolean;
  hasApiKey: boolean;
  invitationSubject: string;
  invitationBodyHtml: string;
  reminderSubject: string;
  reminderBodyHtml: string;
  thankYouSubject: string | null;
  thankYouBodyHtml: string | null;
}

export interface UpdateEmailSettingsInput {
  providerType?: "SMTP" | "RESEND" | "SENDGRID" | "SES" | "BREVO";
  fromName?: string;
  fromEmail?: string;
  replyTo?: string | null;
  smtpHost?: string | null;
  smtpPort?: number | null;
  smtpUser?: string | null;
  smtpPass?: string;
  apiKey?: string;
  invitationSubject?: string;
  invitationBodyHtml?: string;
  reminderSubject?: string;
  reminderBodyHtml?: string;
  thankYouSubject?: string | null;
  thankYouBodyHtml?: string | null;
}

/**
 * Gets or creates tenant email settings (§10.5, API #15).
 */
export async function getTenantEmailSettings(tenantId: string): Promise<AdminEmailSettingsView> {
  const list = await db
    .select()
    .from(schema.emailSettings)
    .where(
      and(
        eq(schema.emailSettings.tenantId, tenantId),
        eq(schema.emailSettings.scope, "TENANT")
      )
    )
    .limit(1);

  let record = list[0];
  if (!record) {
    // Create default Level 1 email settings
    const [created] = await db
      .insert(schema.emailSettings)
      .values({
        tenantId,
        scope: "TENANT",
        providerType: "SMTP",
        fromName: "Ban Tổ Chức Picity",
        fromEmail: "ve-moi@picity.vn",
        replyTo: "hotro@picity.vn",
        invitationSubject: "Vé mời tham dự sự kiện - [Tên Sự Kiện]",
        invitationBodyHtml: "<p>Kính gửi Quý khách, dưới đây là vé mời tham dự sự kiện của Quý khách.</p>",
        reminderSubject: "Nhắc lịch tham dự sự kiện - [Tên Sự Kiện]",
        reminderBodyHtml: "<p>Kính gửi Quý khách, sự kiện sẽ diễn ra trong thời gian sắp tới.</p>",
      })
      .returning();
    record = created;
  }

  // Level determination: Level 2 if domain is verified with SPF/DKIM/DMARC (§10.5)
  // For Phase 1 tenant default, it is Level 1 unless configured
  const level: 1 | 2 = 1;
  const levelName = "Mức 1 — Gửi từ địa chỉ mặc định của hệ thống";

  return {
    id: record.id,
    scope: record.scope,
    providerType: record.providerType,
    level,
    levelName,
    fromName: record.fromName,
    fromEmail: record.fromEmail,
    replyTo: record.replyTo,
    smtpHost: record.smtpHost,
    smtpPort: record.smtpPort,
    smtpUser: record.smtpUser,
    hasSmtpPass: Boolean(record.smtpPassEncrypted),
    hasApiKey: Boolean(record.apiKeyEncrypted),
    invitationSubject: record.invitationSubject,
    invitationBodyHtml: record.invitationBodyHtml,
    reminderSubject: record.reminderSubject,
    reminderBodyHtml: record.reminderBodyHtml,
    thankYouSubject: record.thankYouSubject,
    thankYouBodyHtml: record.thankYouBodyHtml,
  };
}

/**
 * Updates tenant email settings (§10.5, API #15).
 */
export async function updateTenantEmailSettings(
  tenantId: string,
  userId: string,
  input: UpdateEmailSettingsInput
): Promise<AdminEmailSettingsView> {
  const current = await getTenantEmailSettings(tenantId);

  // Validate 3 separate fields (§10.5)
  if (input.fromName !== undefined) {
    if (input.fromName.includes("\n") || input.fromName.includes("\r")) {
      const error: any = new Error("Tên hiển thị người gửi không được chứa ký tự xuống dòng");
      error.statusCode = 422;
      error.code = "INVALID_FROM_NAME";
      throw error;
    }
  }

  if (input.fromEmail !== undefined) {
    if (!input.fromEmail.includes("@") || input.fromEmail.includes(" ")) {
      const error: any = new Error("Địa chỉ gửi không hợp lệ");
      error.statusCode = 422;
      error.code = "INVALID_FROM_EMAIL";
      throw error;
    }
  }

  if (input.replyTo !== undefined && input.replyTo !== null && input.replyTo.trim() !== "") {
    if (!input.replyTo.includes("@") || input.replyTo.includes(" ")) {
      const error: any = new Error("Địa chỉ nhận phản hồi không hợp lệ");
      error.statusCode = 422;
      error.code = "INVALID_REPLY_TO";
      throw error;
    }
  }

  const patchData: any = {
    updatedBy: userId,
    updatedAt: new Date().toISOString(),
  };

  if (input.providerType) patchData.providerType = input.providerType;
  if (input.fromName) patchData.fromName = input.fromName.trim();
  if (input.fromEmail) patchData.fromEmail = input.fromEmail.trim().toLowerCase();
  if (input.replyTo !== undefined) patchData.replyTo = input.replyTo ? input.replyTo.trim().toLowerCase() : null;
  if (input.smtpHost !== undefined) patchData.smtpHost = input.smtpHost;
  if (input.smtpPort !== undefined) patchData.smtpPort = input.smtpPort;
  if (input.smtpUser !== undefined) patchData.smtpUser = input.smtpUser;

  if (input.smtpPass) {
    patchData.smtpPassEncrypted = encryptSecret(input.smtpPass);
  }
  if (input.apiKey) {
    patchData.apiKeyEncrypted = encryptSecret(input.apiKey);
  }

  if (input.invitationSubject) patchData.invitationSubject = input.invitationSubject;
  if (input.invitationBodyHtml) patchData.invitationBodyHtml = input.invitationBodyHtml;
  if (input.reminderSubject) patchData.reminderSubject = input.reminderSubject;
  if (input.reminderBodyHtml) patchData.reminderBodyHtml = input.reminderBodyHtml;
  if (input.thankYouSubject !== undefined) patchData.thankYouSubject = input.thankYouSubject;
  if (input.thankYouBodyHtml !== undefined) patchData.thankYouBodyHtml = input.thankYouBodyHtml;

  await db
    .update(schema.emailSettings)
    .set(patchData)
    .where(eq(schema.emailSettings.id, current.id));

  return await getTenantEmailSettings(tenantId);
}

/**
 * Sends a test email to verify configuration (§10.5, API #15).
 */
export async function testSendEmail(
  tenantId: string,
  toEmail: string
): Promise<{ success: boolean; message: string }> {
  if (!toEmail || !toEmail.includes("@")) {
    return { success: false, message: "Địa chỉ email nhận không hợp lệ" };
  }

  const settings = await getTenantEmailSettings(tenantId);
  const resolved = await resolveEmailSettings(tenantId);

  const result = await sendEmailWithProvider(
    {
      to: toEmail,
      fromName: settings.fromName,
      fromEmail: settings.fromEmail,
      subject: `[Kiểm tra] Thư thử nghiệm cấu hình email Picity Check-in`,
      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #0A2969;">
          <h2>Kiểm tra kết nối email thành công!</h2>
          <p>Đây là thư thử nghiệm gửi từ hệ thống Picity Check-in theo cấu hình hiện tại của bạn.</p>
          <ul>
            <li><strong>Người gửi:</strong> ${settings.fromName} &lt;${settings.fromEmail}&gt;</li>
            <li><strong>Mức gửi:</strong> ${settings.levelName}</li>
            <li><strong>Thời gian:</strong> ${new Date().toLocaleString("vi-VN")}</li>
          </ul>
        </div>
      `,
      text: `Kiểm tra kết nối email thành công! Thư thử nghiệm gửi từ ${settings.fromName}.`,
    },
    resolved
  );

  return {
    success: result.success,
    message: result.success
      ? `Email kiểm tra đã được gửi thành công tới ${toEmail}`
      : `Gửi email kiểm tra thất bại: ${result.errorMessage || "Lỗi nhà cung cấp"}`,
  };
}
