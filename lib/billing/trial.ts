import crypto from "crypto";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { addDays, addHours, now, nowIso, parseBillingDate } from "./clock";
import { checkBillingRateLimit, peekBillingRateLimit } from "./rate-limit";
import { verifyTrialCaptcha } from "./captcha";
import { trackServerEvent } from "./tracking";
import { assessTrialSignupRisk } from "./trial-abuse";
import {
  normalizeAndValidateEmail,
  normalizePhone,
  stripHtml,
} from "@/lib/registration/validation";
import { getPrimaryAdminBaseUrl, isReservedEventSlug, suggestNonReservedSlug } from "@/lib/saas/config";
import { getSystemSettings } from "@/lib/super/system-settings";
import { escapeHtml } from "@/lib/email/composer";
import { dispatchSystemEmail } from "@/lib/email/system-dispatch";
import { issueAuthToken } from "@/lib/auth/tokens";
import { ensureSupabaseAuthUser } from "@/lib/auth/emails";
import { logAudit } from "@/lib/audit/log";
import { slugify } from "@/lib/admin/events";
import { DEFAULT_ATTENDEE_TYPES, EVENT_PRESETS } from "@/lib/presets";
import { DEFAULT_PRIVACY_VERSION, DEFAULT_TERMS_VERSION } from "@/lib/legal";
import type { SendEmailOptions, SendEmailResult, EmailSettingsResolved } from "@/lib/email/types";

export const TRIAL_SIGNUP_GENERIC_MESSAGE =
  "Nếu email hợp lệ, bạn sẽ nhận được email xác thực trong vài phút.";

export const TRIAL_RATE_LIMIT_MESSAGE =
  "Bạn đã gửi quá nhiều lần, vui lòng thử lại sau.";

export const TRIAL_TOKEN_INVALID_MESSAGE =
  "Liên kết xác thực không hợp lệ hoặc đã hết hạn.";

const TRIAL_IP_HOURLY_LIMIT = 5;
const TRIAL_IP_DAILY_LIMIT = 20;
const TRIAL_EMAIL_PENDING_DAILY_LIMIT = 2;
const TRIAL_PHONE_90D_LIMIT = 2;
const TRIAL_RESEND_24H_LIMIT = 3;
const TRIAL_VERIFY_FAIL_IP_LIMIT = 10;
const TRIAL_TOKEN_TTL_HOURS = 24;

export interface TrialError extends Error {
  statusCode: number;
  code: string;
}

function createTrialError(message: string, statusCode: number, code: string): TrialError {
  const err = new Error(message) as TrialError;
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

/**
 * Canonical email normalization for trial anti-abuse (§12, test P2-54):
 * - validates email syntax
 * - lowercases full address
 * - strips `+alias` across domains
 * - strips dots in local part and converts `googlemail.com` -> `gmail.com`
 */
export function normalizeTrialEmail(raw: string): {
  valid: boolean;
  email: string;
  normalizedEmail: string;
} {
  const checked = normalizeAndValidateEmail(raw);
  if (!checked.valid) {
    return { valid: false, email: "", normalizedEmail: "" };
  }

  const email = checked.normalized.toLowerCase();
  const [rawLocal, rawDomain] = email.split("@");
  if (!rawLocal || !rawDomain) {
    return { valid: false, email: "", normalizedEmail: "" };
  }

  const domain = rawDomain === "googlemail.com" ? "gmail.com" : rawDomain;
  let local = rawLocal.split("+")[0] || rawLocal;
  if (domain === "gmail.com") {
    local = local.replace(/\./g, "");
  }

  return {
    valid: Boolean(local),
    email,
    normalizedEmail: `${local}@${domain}`,
  };
}

export function normalizeTrialPhone(raw: string): { valid: boolean; normalized: string } {
  return normalizePhone(raw);
}

export function hashTrialToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken, "utf8").digest("hex");
}

export function hashIpAddress(ip: string): string {
  const clean = (ip || "127.0.0.1").trim();
  return crypto.createHash("sha256").update(`trial-ip:${clean}`, "utf8").digest("hex");
}

export function sanitizeUtmField(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const cleaned = stripHtml(val).slice(0, 100);
  return cleaned || null;
}

export type DirectTrialEmailSender = (
  options: SendEmailOptions,
  settings: EmailSettingsResolved
) => Promise<SendEmailResult>;

let trialEmailSenderOverride: DirectTrialEmailSender | null = null;
let trialStrictSystemCheckOverride: boolean | null = null;

export function setTrialEmailSenderForTests(fn: DirectTrialEmailSender | null): void {
  trialEmailSenderOverride = fn;
}

export function setTrialStrictSystemConfigForTests(strict: boolean | null): void {
  trialStrictSystemCheckOverride = strict;
}

async function sendTrialVerificationEmailDirect(params: {
  toEmail: string;
  contactName: string;
  companyName: string;
  verifyUrl: string;
  trialDays: number;
  idempotencyKey?: string;
}): Promise<{ success: boolean; misconfiguredError?: string | null; errorMessage?: string }> {
  const subject = `Xác thực đăng ký dùng thử ${params.trialDays} ngày — Check-in sự kiện`;
  const html = `<div style="font-family:'Be Vietnam Pro',sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a">
    <h2 style="color:#0A2969;margin-top:0">Xác thực tài khoản dùng thử</h2>
    <p>Xin chào <strong>${escapeHtml(params.contactName)}</strong>,</p>
    <p>Cảm ơn <strong>${escapeHtml(params.companyName)}</strong> đã đăng ký dùng thử miễn phí ${params.trialDays} ngày Check-in sự kiện.</p>
    <p>Vui lòng bấm nút bên dưới trong vòng 24 giờ để hoàn tất kích hoạt không gian làm việc và sự kiện mẫu của bạn:</p>
    <p style="margin:24px 0"><a href="${escapeHtml(params.verifyUrl)}" style="background:#0A2969;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:700;display:inline-block">Xác thực email và bắt đầu</a></p>
    <p style="font-size:12px;color:#64748b">Nếu nút không bấm được, mở liên kết: ${escapeHtml(params.verifyUrl)}</p>
    <p style="font-size:12px;color:#64748b">Dùng thử ${params.trialDays} ngày — không cần thẻ, không tự động trừ tiền.</p>
  </div>`;
  const text = `Xin chào ${params.contactName}. Xác thực dùng thử ${params.trialDays} ngày cho ${params.companyName} (hiệu lực 24 giờ): ${params.verifyUrl}`;

  const dispatchRes = await dispatchSystemEmail({
    kind: "SYSTEM_CRITICAL",
    template: "TRIAL_VERIFY",
    tenantId: null,
    toEmail: params.toEmail,
    subject,
    html,
    text,
    idempotencyKey: params.idempotencyKey,
    strictSystemConfig: trialStrictSystemCheckOverride ?? undefined,
    customSenderOverride: trialEmailSenderOverride || undefined,
  });

  return {
    success: dispatchRes.success,
    misconfiguredError: dispatchRes.misconfiguredError || null,
    errorMessage: dispatchRes.result.errorMessage,
  };
}

export interface SubmitTrialSignupInput {
  companyName?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  consentAccepted?: boolean;
  captchaToken?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  ip?: string;
  originBaseUrl?: string;
}

/**
 * B2-02: Public trial signup (§4.1, §4.3, §12, Appendix E.2).
 * - Never creates a tenant before email verification.
 * - Sends verification email directly (not via `jobs` queue, since no `tenantId` exists yet).
 * - Always returns the same neutral 200 message to avoid email enumeration.
 */
export async function submitTrialSignup(input: SubmitTrialSignupInput): Promise<{
  message: string;
  signupId?: string;
}> {
  const sysSettings = await getSystemSettings();
  if (sysSettings.operational.maintenanceMode) {
    throw createTrialError(
      "Hệ thống đang bảo trì. Vui lòng quay lại sau ít phút.",
      503,
      "MAINTENANCE_MODE"
    );
  }

  const companyName = stripHtml(input.companyName || "");
  const contactName = stripHtml(input.contactName || "");
  const emailCheck = normalizeTrialEmail(input.email || "");
  const phoneCheck = normalizeTrialPhone(input.phone || "");

  if (
    companyName.length < 2 ||
    companyName.length > 120 ||
    contactName.length < 2 ||
    contactName.length > 100 ||
    !emailCheck.valid ||
    !phoneCheck.valid ||
    input.consentAccepted !== true
  ) {
    throw createTrialError(
      "Vui lòng điền đủ thông tin hợp lệ và đồng ý Điều khoản sử dụng + Chính sách bảo mật.",
      422,
      "VALIDATION_ERROR"
    );
  }

  const captchaResult = await verifyTrialCaptcha({
    token: input.captchaToken,
    ip: input.ip,
  });
  if (!captchaResult.ok) {
    throw createTrialError(
      "Xác minh bảo mật chưa hợp lệ. Vui lòng thử lại.",
      422,
      "CAPTCHA_INVALID"
    );
  }

  const ipHash = hashIpAddress(input.ip || "127.0.0.1");

  // 1. IP rate limits (5/hr + 20/day), uniform 429 message (§12)
  const [hourlyIp, dailyIp] = await Promise.all([
    checkBillingRateLimit(`trial:signup:ip:1h:${ipHash}`, TRIAL_IP_HOURLY_LIMIT, 3600),
    checkBillingRateLimit(`trial:signup:ip:24h:${ipHash}`, TRIAL_IP_DAILY_LIMIT, 86400),
  ]);
  if (!hourlyIp.allowed || !dailyIp.allowed) {
    throw createTrialError(TRIAL_RATE_LIMIT_MESSAGE, 429, "RATE_LIMITED");
  }

  const currentNow = now();
  const currentIso = currentNow.toISOString();
  const ninetyDaysAgoIso = addDays(currentNow, -90).toISOString();
  const oneDayAgoIso = addHours(currentNow, -24).toISOString();
  const expiresAtIso = addHours(currentNow, TRIAL_TOKEN_TTL_HOURS).toISOString();
  const trialDays = Math.min(30, Math.max(1, Number(sysSettings.operational.trialDays) || 14));

  // 2. Check existing user/verified trial BEFORE phone cap so duplicate email remains neutral 200 (§4.1 step 3 & 5)
  const [existingVerifiedSignup] = await db
    .select({ id: schema.trialSignups.id })
    .from(schema.trialSignups)
    .where(
      and(
        eq(schema.trialSignups.normalizedEmail, emailCheck.normalizedEmail),
        eq(schema.trialSignups.status, "VERIFIED")
      )
    )
    .limit(1);

  if (existingVerifiedSignup) {
    return { message: TRIAL_SIGNUP_GENERIC_MESSAGE };
  }

  // Also check `users` table (including Gmail dot/alias variations on same domain)
  const emailDomain = emailCheck.normalizedEmail.split("@")[1] || "";
  const candidateUsers =
    emailDomain === "gmail.com"
      ? await db
          .select({ id: schema.users.id, email: schema.users.email })
          .from(schema.users)
          .where(sql`lower(${schema.users.email}) LIKE '%@gmail.com' OR lower(${schema.users.email}) LIKE '%@googlemail.com'`)
      : await db
          .select({ id: schema.users.id, email: schema.users.email })
          .from(schema.users)
          .where(eq(schema.users.email, emailCheck.email));

  const matchedExistingUser = candidateUsers.some((u) => {
    const uNorm = normalizeTrialEmail(u.email);
    return uNorm.valid && uNorm.normalizedEmail === emailCheck.normalizedEmail;
  });

  if (matchedExistingUser) {
    return { message: TRIAL_SIGNUP_GENERIC_MESSAGE };
  }

  // 3. Phone limit: max 2 verified trial tenants per phone in 90 days (§12)
  const [verifiedPhoneCountRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.trialSignups)
    .where(
      and(
        eq(schema.trialSignups.normalizedPhone, phoneCheck.normalized),
        eq(schema.trialSignups.status, "VERIFIED"),
        gte(schema.trialSignups.verifiedAt, ninetyDaysAgoIso)
      )
    );
  if ((verifiedPhoneCountRow?.count ?? 0) >= TRIAL_PHONE_90D_LIMIT) {
    throw createTrialError(TRIAL_RATE_LIMIT_MESSAGE, 429, "RATE_LIMITED");
  }

  const baseUrl = (input.originBaseUrl || getPrimaryAdminBaseUrl()).replace(/\/+$/, "");
  const utmSource = sanitizeUtmField(input.utmSource);
  const utmMedium = sanitizeUtmField(input.utmMedium);
  const utmCampaign = sanitizeUtmField(input.utmCampaign);

  // 4. Active unexpired PENDING signup -> resend verification email (max 3/24h, §4.1 step 5 + §12)
  const [latestPending] = await db
    .select()
    .from(schema.trialSignups)
    .where(
      and(
        eq(schema.trialSignups.normalizedEmail, emailCheck.normalizedEmail),
        eq(schema.trialSignups.status, "PENDING")
      )
    )
    .orderBy(desc(schema.trialSignups.createdAt))
    .limit(1);

  const latestPendingExpires = parseBillingDate(latestPending?.tokenExpiresAt);
  if (latestPending && latestPendingExpires && latestPendingExpires.getTime() > currentNow.getTime()) {
    const lastResentAt = parseBillingDate(latestPending.lastResentAt || latestPending.createdAt);
    const inSame24h = Boolean(lastResentAt && lastResentAt.getTime() >= addHours(currentNow, -24).getTime());
    if (inSame24h && latestPending.resendCount >= TRIAL_RESEND_24H_LIMIT) {
      throw createTrialError(TRIAL_RATE_LIMIT_MESSAGE, 429, "RATE_LIMITED");
    }

    const rawToken = crypto.randomBytes(32).toString("base64url");
    const tokenHash = hashTrialToken(rawToken);
    const verifyUrl = `${baseUrl}/api/public/trial-verify?token=${encodeURIComponent(rawToken)}`;

    const emailRes = await sendTrialVerificationEmailDirect({
      toEmail: emailCheck.email,
      contactName,
      companyName,
      verifyUrl,
      trialDays,
      idempotencyKey: `trial-verify-resend:${latestPending.id}:${crypto.randomUUID()}`,
    });
    if (!emailRes.success) {
      if (emailRes.misconfiguredError) {
        throw createTrialError(
          "Hệ thống email xác thực tạm thời chưa sẵn sàng. Vui lòng thử lại sau.",
          503,
          "SYSTEM_EMAIL_NOT_CONFIGURED"
        );
      }
      throw createTrialError(
        "Không gửi được email xác thực lúc này. Vui lòng thử lại sau.",
        502,
        "EMAIL_SEND_FAILED"
      );
    }

    await db
      .update(schema.trialSignups)
      .set({
        tokenHash,
        tokenExpiresAt: expiresAtIso,
        resendCount: inSame24h ? latestPending.resendCount + 1 : 1,
        lastResentAt: currentIso,
        ipHash,
        updatedAt: currentIso,
      })
      .where(eq(schema.trialSignups.id, latestPending.id));

    return { message: TRIAL_SIGNUP_GENERIC_MESSAGE, signupId: latestPending.id };
  }

  // 5. Mark any stale expired PENDING rows for this email as EXPIRED
  if (latestPending) {
    await db
      .update(schema.trialSignups)
      .set({ status: "EXPIRED", updatedAt: currentIso })
      .where(
        and(
          eq(schema.trialSignups.normalizedEmail, emailCheck.normalizedEmail),
          eq(schema.trialSignups.status, "PENDING")
        )
      );
  }

  // 6. Check max 2 trial_signups rows per normalized email in 24h (§12)
  const [recentEmailCountRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.trialSignups)
    .where(
      and(
        eq(schema.trialSignups.normalizedEmail, emailCheck.normalizedEmail),
        gte(schema.trialSignups.createdAt, oneDayAgoIso)
      )
    );
  if ((recentEmailCountRow?.count ?? 0) >= TRIAL_EMAIL_PENDING_DAILY_LIMIT) {
    throw createTrialError(TRIAL_RATE_LIMIT_MESSAGE, 429, "RATE_LIMITED");
  }

  // 7. Create PENDING trial_signup and dispatch verification email synchronously (§12)
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashTrialToken(rawToken);
  const verifyUrl = `${baseUrl}/api/public/trial-verify?token=${encodeURIComponent(rawToken)}`;

  const [created] = await db
    .insert(schema.trialSignups)
    .values({
      email: emailCheck.email,
      normalizedEmail: emailCheck.normalizedEmail,
      companyName,
      contactName,
      phone: input.phone!.trim(),
      normalizedPhone: phoneCheck.normalized,
      tokenHash,
      tokenExpiresAt: expiresAtIso,
      status: "PENDING",
      ipHash,
      utmSource,
      utmMedium,
      utmCampaign,
      resendCount: 0,
      termsVersion: DEFAULT_TERMS_VERSION,
      privacyVersion: DEFAULT_PRIVACY_VERSION,
      consentedAt: currentIso,
      createdAt: currentIso,
      updatedAt: currentIso,
    })
    .returning({ id: schema.trialSignups.id });

  const emailRes = await sendTrialVerificationEmailDirect({
    toEmail: emailCheck.email,
    contactName,
    companyName,
    verifyUrl,
    trialDays,
    idempotencyKey: `trial-verify:${created.id}`,
  });

  if (!emailRes.success) {
    // Roll back pending row if synchronous initial dispatch failed so quota isn't burned (E-22)
    await db.delete(schema.trialSignups).where(eq(schema.trialSignups.id, created.id));
    if (emailRes.misconfiguredError) {
      throw createTrialError(
        "Hệ thống email xác thực tạm thời chưa sẵn sàng. Vui lòng thử lại sau.",
        503,
        "SYSTEM_EMAIL_NOT_CONFIGURED"
      );
    }
    throw createTrialError(
      "Không gửi được email xác thực lúc này. Vui lòng thử lại sau.",
      502,
      "EMAIL_SEND_FAILED"
    );
  }

  const risk = await assessTrialSignupRisk({
    email: emailCheck.email,
    normalizedEmail: emailCheck.normalizedEmail,
    normalizedPhone: phoneCheck.normalized,
    ipHash,
  });

  if (risk.flags.length > 0) {
    await logAudit({
      tenantId: null,
      action: "billing.trial_signup_flagged",
      entityType: "trial_signup",
      entityId: created.id,
      detail: {
        riskScore: risk.score,
        riskLevel: risk.level,
        flags: risk.flags,
        ipCount24h: risk.ipCount24h,
        needsIpReview: risk.needsIpReview,
      },
    }).catch(() => {});
  }

  void trackServerEvent({
    name: "trial_signup",
    clientId: created.id,
    params: {
      ...(utmSource ? { utm_source: utmSource } : {}),
      ...(utmMedium ? { utm_medium: utmMedium } : {}),
      ...(utmCampaign ? { utm_campaign: utmCampaign } : {}),
    },
  }).catch(() => {});

  return {
    message: TRIAL_SIGNUP_GENERIC_MESSAGE,
    signupId: created.id,
  };
}

export interface VerifyTrialTokenResult {
  tenantId: string;
  planExpiresAt: string;
  trialDays: number;
  sampleEventId: string;
  setPasswordPath: string;
}

/**
 * B2-03: Verifies email token, creates Auth user + TRIAL tenant + DRAFT sample event (§4.1 step 4, Appendix E.3).
 * Locks IP temporarily after 10 wrong attempts in 1 hour (§12).
 */
export async function verifyTrialToken(params: {
  token: string;
  ip?: string;
}): Promise<VerifyTrialTokenResult> {
  const sysSettings = await getSystemSettings();
  if (sysSettings.operational.maintenanceMode) {
    throw createTrialError(
      "Hệ thống đang bảo trì. Vui lòng quay lại sau ít phút.",
      503,
      "MAINTENANCE_MODE"
    );
  }

  const ip = params.ip || "127.0.0.1";
  const ipHash = hashIpAddress(ip);
  const failKey = `trial:verify:fail:ip:${ipHash}`;

  const failPeek = await peekBillingRateLimit(failKey, TRIAL_VERIFY_FAIL_IP_LIMIT);
  if (!failPeek.allowed) {
    throw createTrialError(TRIAL_RATE_LIMIT_MESSAGE, 429, "RATE_LIMITED");
  }

  const cleanToken = (params.token || "").trim();
  if (!cleanToken || cleanToken.length < 16) {
    await checkBillingRateLimit(failKey, TRIAL_VERIFY_FAIL_IP_LIMIT, 3600);
    throw createTrialError(TRIAL_TOKEN_INVALID_MESSAGE, 400, "TRIAL_TOKEN_INVALID");
  }

  const tokenHash = hashTrialToken(cleanToken);
  const currentNow = now();
  const currentIso = currentNow.toISOString();
  const trialDays = Math.min(30, Math.max(1, Number(sysSettings.operational.trialDays) || 14));
  const expiresAtIso = addDays(currentNow, trialDays).toISOString();

  let txResult: {
    tenantId: string;
    tenantName: string;
    adminUserId: string;
    adminEmail: string;
    adminName: string;
    sampleEventId: string;
  } | null = null;
  let invalidReasonDetected = false;

  try {
    txResult = await db.transaction(async (tx) => {
      const [signup] = await tx
        .select()
        .from(schema.trialSignups)
        .where(eq(schema.trialSignups.tokenHash, tokenHash))
        .for("update")
        .limit(1);

      const signupExpires = parseBillingDate(signup?.tokenExpiresAt);
      if (
        !signup ||
        signup.status !== "PENDING" ||
        !signupExpires ||
        signupExpires.getTime() <= currentNow.getTime()
      ) {
        if (signup && signup.status === "PENDING" && signupExpires && signupExpires.getTime() <= currentNow.getTime()) {
          await tx
            .update(schema.trialSignups)
            .set({ status: "EXPIRED", updatedAt: currentIso })
            .where(eq(schema.trialSignups.id, signup.id));
        }
        invalidReasonDetected = true;
        return null;
      }

      // Guard against concurrent duplicate registration with same email
      const [existingUser] = await tx
        .select({ id: schema.users.id })
        .from(schema.users)
        .where(eq(schema.users.email, signup.email))
        .limit(1);
      if (existingUser) {
        await tx
          .update(schema.trialSignups)
          .set({ status: "EXPIRED", updatedAt: currentIso })
          .where(eq(schema.trialSignups.id, signup.id));
        invalidReasonDetected = true;
        return null;
      }

      // Unique tenant slug
      let tenantSlug = slugify(signup.companyName) || `doanh-nghiep-${crypto.randomBytes(3).toString("hex")}`;
      if (isReservedEventSlug(tenantSlug)) {
        tenantSlug = suggestNonReservedSlug(tenantSlug);
      }
      const [existingTenant] = await tx
        .select({ id: schema.tenants.id })
        .from(schema.tenants)
        .where(eq(schema.tenants.slug, tenantSlug))
        .limit(1);
      if (existingTenant) {
        tenantSlug = `${tenantSlug}-${crypto.randomBytes(2).toString("hex")}`;
      }

      const [tenant] = await tx
        .insert(schema.tenants)
        .values({
          name: signup.companyName,
          slug: tenantSlug,
          status: "ACTIVE",
          plan: "STANDARD",
          planKey: "STANDARD",
          registrationSource: "TRIAL",
          planStartedAt: currentIso,
          planExpiresAt: expiresAtIso,
          contactName: signup.contactName,
          contactPhone: signup.normalizedPhone,
          contactEmail: signup.email,
          allowCustomDomains: true,
          maxCustomDomainsPerEvent: 1,
          brandConfig: {
            primaryColor: "#0A2969",
            secondaryColor: "#00D2D3",
            fontKey: "be-vietnam-pro",
          },
          createdAt: currentIso,
          updatedAt: currentIso,
        })
        .returning();

      const [adminUser] = await tx
        .insert(schema.users)
        .values({
          tenantId: tenant.id,
          name: signup.contactName,
          email: signup.email,
          role: "ADMIN",
          isActive: false,
          inviteState: "PENDING",
          createdAt: currentIso,
          updatedAt: currentIso,
        })
        .returning();

      // Seed 1 tenant-owned sample DRAFT event (§4.1 step 4, §22)
      const [defaultTemplate] = await tx
        .select({ id: schema.invitationTemplates.id })
        .from(schema.invitationTemplates)
        .where(eq(schema.invitationTemplates.key, "navy-sang-trong"))
        .limit(1);

      const preset = EVENT_PRESETS.THAM_QUAN_NHA_MAU;
      const sampleStartsAt = addDays(currentNow, 14);
      const sampleEndsAt = addHours(sampleStartsAt, 4);
      const sampleDeadline = addDays(currentNow, 13);
      let sampleSlug = `${tenantSlug}-su-kien-mau-${crypto.randomBytes(2).toString("hex")}`;
      if (isReservedEventSlug(sampleSlug)) {
        sampleSlug = suggestNonReservedSlug(sampleSlug);
      }

      const [sampleEvent] = await tx
        .insert(schema.events)
        .values({
          tenantId: tenant.id,
          createdBy: adminUser.id,
          name: "[MẪU] Sự Kiện Trải Nghiệm Check-in",
          slug: sampleSlug,
          description:
            "Sự kiện mẫu tạo sẵn để bạn thử mở đăng ký, nhận vé QR, quét tại lễ tân và xem màn chào sự kiện.",
          location: "Địa điểm sự kiện mẫu (có thể chỉnh sửa trong Wizard)",
          startsAt: sampleStartsAt.toISOString(),
          endsAt: sampleEndsAt.toISOString(),
          registrationDeadline: sampleDeadline.toISOString(),
          capacity: 30,
          ticketPrefix: "PCT",
          status: "DRAFT",
          presetKey: "THAM_QUAN_NHA_MAU",
          registrationMode: preset.registrationMode,
          slotsEnabled: preset.slotsEnabled,
          companionsEnabled: preset.companionsEnabled,
          reminderConfig: preset.reminderConfig,
          formConfig: {
            isSample: true,
            requireSaleCode: false,
            requireAgency: true,
            customFields: [],
          },
          embedConfig: {
            enabled: false,
            allowedOrigins: [],
          },
          consentConfig: preset.consentConfig,
          invitationConfig: {
            templateKey: "navy-sang-trong",
            templateId: defaultTemplate?.id || null,
          },
          lcdConfig: {
            tokenHash: crypto
              .createHash("sha256")
              .update(crypto.randomBytes(24).toString("hex"))
              .digest("hex"),
            standbyMessage: "Chào mừng Quý khách đến với sự kiện",
            welcomeDurationSeconds: 10,
          },
          createdAt: currentIso,
          updatedAt: currentIso,
        })
        .returning();

      for (const at of DEFAULT_ATTENDEE_TYPES) {
        await tx.insert(schema.attendeeTypes).values({
          tenantId: tenant.id,
          eventId: sampleEvent.id,
          code: at.code,
          name: at.name,
          colorHex: at.colorHex,
          quota: at.quota,
          publicSelectable: at.publicSelectable,
          receptionNote: at.receptionNote,
          sortOrder: at.sortOrder,
          isActive: true,
        });
      }

      await tx.insert(schema.eventTimeSlots).values([
        {
          tenantId: tenant.id,
          eventId: sampleEvent.id,
          label: "Ca sáng (08:30 - 10:30)",
          startsAt: addHours(sampleStartsAt, 0).toISOString(),
          endsAt: addHours(sampleStartsAt, 2).toISOString(),
          capacity: 15,
          sortOrder: 1,
          isActive: true,
        },
        {
          tenantId: tenant.id,
          eventId: sampleEvent.id,
          label: "Ca trưa (10:30 - 12:30)",
          startsAt: addHours(sampleStartsAt, 2).toISOString(),
          endsAt: addHours(sampleStartsAt, 4).toISOString(),
          capacity: 15,
          sortOrder: 2,
          isActive: true,
        },
      ]);

      await tx.insert(schema.agencies).values([
        {
          tenantId: tenant.id,
          eventId: sampleEvent.id,
          name: "Sàn đối tác mẫu",
          quota: 15,
          sortOrder: 1,
          isActive: true,
        },
        {
          tenantId: tenant.id,
          eventId: sampleEvent.id,
          name: "Khách tự do",
          quota: 15,
          sortOrder: 2,
          isActive: true,
        },
      ]);

      await tx
        .update(schema.trialSignups)
        .set({
          status: "VERIFIED",
          tenantId: tenant.id,
          verifiedAt: currentIso,
          updatedAt: currentIso,
        })
        .where(eq(schema.trialSignups.id, signup.id));

      return {
        tenantId: tenant.id,
        tenantName: tenant.name,
        adminUserId: adminUser.id,
        adminEmail: adminUser.email,
        adminName: adminUser.name,
        sampleEventId: sampleEvent.id,
      };
    });
  } catch (err: any) {
    if (err?.statusCode) throw err;
    throw err;
  }

  if (invalidReasonDetected || !txResult) {
    await checkBillingRateLimit(failKey, TRIAL_VERIFY_FAIL_IP_LIMIT, 3600);
    throw createTrialError(TRIAL_TOKEN_INVALID_MESSAGE, 400, "TRIAL_TOKEN_INVALID");
  }

  // Provision Supabase Auth user & 48h single-use invite token so user sets their password (§11.2 Phase 1)
  await ensureSupabaseAuthUser({
    userId: txResult.adminUserId,
    email: txResult.adminEmail,
    name: txResult.adminName,
  });

  const inviteToken = await issueAuthToken({
    userId: txResult.adminUserId,
    purpose: "INVITE",
    ttlHours: 48,
    createdBy: null,
    revokePrevious: true,
  });

  await db
    .update(schema.users)
    .set({
      inviteExpiresAt: inviteToken.expiresAt,
      updatedAt: nowIso(),
    })
    .where(eq(schema.users.id, txResult.adminUserId));

  await logAudit({
    tenantId: txResult.tenantId,
    actorUserId: txResult.adminUserId,
    action: "trial.verified",
    entityType: "tenant",
    entityId: txResult.tenantId,
    detail: {
      trialDays,
      planExpiresAt: expiresAtIso,
      sampleEventId: txResult.sampleEventId,
    },
    ip,
  });

  void trackServerEvent({
    name: "trial_verified",
    clientId: txResult.tenantId,
  }).catch(() => {});

  return {
    tenantId: txResult.tenantId,
    planExpiresAt: expiresAtIso,
    trialDays,
    sampleEventId: txResult.sampleEventId,
    setPasswordPath: `/reset-password?token=${encodeURIComponent(
      inviteToken.rawToken
    )}&mode=invite&trial=1`,
  };
}
