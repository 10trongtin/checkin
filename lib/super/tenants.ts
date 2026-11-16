import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import { and, desc, eq, gte, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { logAudit } from "@/lib/audit/log";
import { encryptSecret } from "@/lib/crypto/encryption";
import { sendEmailWithProvider, resolveEmailSettings } from "@/lib/email/service";
import { escapeHtml } from "@/lib/email/composer";
import { getPrimaryAdminBaseUrl, invalidateHostCache } from "@/lib/saas/host";
import { invalidateSystemSettingsCache } from "@/lib/super/system-settings";
import {
  DEFAULT_PLAN_LIMITS,
  getTenantPlanLimits,
  PlanLimits,
} from "@/lib/saas/limits";

export type TenantPlanType = "INTERNAL" | "STANDARD" | "PREMIUM" | "CUSTOM";
export type TenantStatusType = "ACTIVE" | "SUSPENDED";

export const VALID_PLANS: TenantPlanType[] = ["INTERNAL", "STANDARD", "PREMIUM", "CUSTOM"];

const CUSTOM_DOMAIN_DEFAULT_ACTION = "system.config.custom_domains";
let cachedAllowNewTenantCustomDomains: boolean | null = null;

/**
 * Reads the system-wide default toggle controlling whether newly created tenants
 * can add custom domains (§10.6, §17.8).
 */
export async function getAllowNewTenantCustomDomains(): Promise<boolean> {
  if (cachedAllowNewTenantCustomDomains !== null) {
    return cachedAllowNewTenantCustomDomains;
  }

  const [latest] = await db
    .select({ detail: schema.auditLogs.detail })
    .from(schema.auditLogs)
    .where(
      and(
        eq(schema.auditLogs.action, CUSTOM_DOMAIN_DEFAULT_ACTION),
        eq(schema.auditLogs.entityType, "system_config")
      )
    )
    .orderBy(desc(schema.auditLogs.createdAt))
    .limit(1);

  const detail = (latest?.detail || {}) as Record<string, unknown>;
  const resolved =
    typeof detail.allowNewTenantCustomDomains === "boolean"
      ? detail.allowNewTenantCustomDomains
      : true;
  cachedAllowNewTenantCustomDomains = resolved;
  return resolved;
}

/**
 * Updates the system-wide default toggle for new tenants' custom domains (§10.6).
 */
export async function setAllowNewTenantCustomDomains(
  actorUserId: string,
  allow: boolean,
  ip?: string | null
): Promise<boolean> {
  const nextVal = Boolean(allow);
  cachedAllowNewTenantCustomDomains = nextVal;

  await logAudit({
    tenantId: null,
    actorUserId,
    action: CUSTOM_DOMAIN_DEFAULT_ACTION,
    entityType: "system_config",
    entityId: null,
    detail: { allowNewTenantCustomDomains: nextVal },
    ip,
  });

  return nextVal;
}

export function clearSystemCustomDomainToggleCache(): void {
  cachedAllowNewTenantCustomDomains = null;
  invalidateSystemSettingsCache();
}

function createSuperError(message: string, statusCode: number, code: string): Error {
  const error: any = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function slugifyTenant(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function serializeLimits(limits: PlanLimits) {
  return {
    maxOpenEvents: Number.isFinite(limits.maxOpenEvents) ? limits.maxOpenEvents : null,
    maxRegistrationsPerEvent: Number.isFinite(limits.maxRegistrationsPerEvent)
      ? limits.maxRegistrationsPerEvent
      : null,
    maxCustomDomainsPerEvent: Number.isFinite(limits.maxCustomDomainsPerEvent)
      ? limits.maxCustomDomainsPerEvent
      : null,
    maxUsers: Number.isFinite(limits.maxUsers) ? limits.maxUsers : null,
  };
}

/**
 * Ensures at least one active SUPER_ADMIN remains in the system (§11).
 */
export async function assertNotLastActiveSuperAdmin(
  targetUserId: string,
  nextState: { role?: string; isActive?: boolean }
): Promise<void> {
  const [target] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.id, targetUserId))
    .limit(1);

  if (!target || target.role !== "SUPER_ADMIN" || !target.isActive) {
    return;
  }

  const willLoseSuper =
    (nextState.role !== undefined && nextState.role !== "SUPER_ADMIN") ||
    nextState.isActive === false;

  if (!willLoseSuper) return;

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.users)
    .where(
      and(
        eq(schema.users.role, "SUPER_ADMIN"),
        eq(schema.users.isActive, true),
        ne(schema.users.id, targetUserId)
      )
    );

  if ((countRow?.count ?? 0) === 0) {
    throw createSuperError(
      "Không thể hạ quyền hoặc khoá Super Admin đang hoạt động cuối cùng của hệ thống.",
      422,
      "LAST_SUPER_ADMIN_PROTECTED"
    );
  }
}

export async function listTenantsWithStats() {
  const tenantRows = await db
    .select()
    .from(schema.tenants)
    .orderBy(desc(schema.tenants.createdAt));

  const results = [];
  for (const t of tenantRows) {
    const [eventStats] = await db
      .select({
        total: sql<number>`count(*)::int`,
        openCount: sql<number>`count(*) filter (where ${schema.events.status} = 'OPEN')::int`,
      })
      .from(schema.events)
      .where(eq(schema.events.tenantId, t.id));

    const [userStats] = await db
      .select({
        activeCount: sql<number>`count(*) filter (where ${schema.users.isActive} = true)::int`,
        totalCount: sql<number>`count(*)::int`,
      })
      .from(schema.users)
      .where(eq(schema.users.tenantId, t.id));

    const [regStats] = await db
      .select({
        total: sql<number>`count(*)::int`,
      })
      .from(schema.registrations)
      .where(eq(schema.registrations.tenantId, t.id));

    const { limits } = await getTenantPlanLimits(t.id);

    results.push({
      id: t.id,
      name: t.name,
      slug: t.slug,
      status: t.status as TenantStatusType,
      plan: t.plan as TenantPlanType,
      planLimits: t.planLimits || null,
      effectiveLimits: serializeLimits(limits),
      primaryDomain: t.primaryDomain,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
      stats: {
        eventsTotal: eventStats?.total ?? 0,
        openEvents: eventStats?.openCount ?? 0,
        usersActive: userStats?.activeCount ?? 0,
        usersTotal: userStats?.totalCount ?? 0,
        registrationsTotal: regStats?.total ?? 0,
      },
    });
  }

  return results;
}

export interface CreateTenantInput {
  name: string;
  slug?: string;
  plan?: TenantPlanType;
  planLimits?: Partial<PlanLimits> | null;
  allowCustomDomains?: boolean;
  adminName: string;
  adminEmail: string;
}

async function provisionAdminInviteViaSystemEmail(params: {
  tenantName: string;
  adminName: string;
  adminEmail: string;
  userId: string;
}): Promise<{
  sent: boolean;
  mode: "SUPABASE_INVITE_EMAIL" | "MANUAL_PASSWORD_SETUP_REQUIRED";
  message: string;
}> {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return {
      sent: false,
      mode: "MANUAL_PASSWORD_SETUP_REQUIRED",
      message:
        "Đã tạo tài khoản Admin trong hệ thống; chưa cấu hình SUPABASE_SERVICE_ROLE_KEY để cấp link kích hoạt tự động.",
    };
  }

  try {
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const randomTempPassword = crypto.randomBytes(24).toString("base64url");
    let authUserId: string | null = null;

    const createRes = await supabaseAdmin.auth.admin.createUser({
      email: params.adminEmail,
      password: randomTempPassword,
      email_confirm: true,
      user_metadata: { name: params.adminName },
    });

    if (createRes.data?.user?.id) {
      authUserId = createRes.data.user.id;
    }

    if (authUserId) {
      await db
        .update(schema.users)
        .set({ authUserId })
        .where(eq(schema.users.id, params.userId));
    }

    const adminBase = getPrimaryAdminBaseUrl();
    const linkRes = await supabaseAdmin.auth.admin.generateLink({
      type: "recovery",
      email: params.adminEmail,
      options: { redirectTo: `${adminBase}/login` },
    });

    const actionLink = linkRes.data?.properties?.action_link;
    if (!actionLink) {
      return {
        sent: false,
        mode: "MANUAL_PASSWORD_SETUP_REQUIRED",
        message: "Đã tạo Supabase Auth user nhưng không sinh được liên kết đặt mật khẩu.",
      };
    }

    // Send via SYSTEM email settings (never touches event email_logs per §17.8)
    const sysEmail = await resolveEmailSettings(null);
    const subject = `Kích hoạt tài khoản quản trị — ${params.tenantName}`;
    const html = `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a">
      <h2 style="color:#0A2969;margin-top:0">Chào mừng đến với Picity Check-in</h2>
      <p>Kính gửi <strong>${escapeHtml(params.adminName)}</strong>,</p>
      <p>Tổ chức <strong>${escapeHtml(params.tenantName)}</strong> vừa được khởi tạo trên hệ thống. Liên kết đặt mật khẩu có hiệu lực trong 48 giờ:</p>
      <p style="margin:24px 0"><a href="${escapeHtml(actionLink)}" style="background:#0A2969;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Đặt mật khẩu và đăng nhập</a></p>
      <p style="font-size:12px;color:#64748b">Nếu bạn không yêu cầu tài khoản này, vui lòng bỏ qua email.</p>
    </div>`;
    const text = `Chào mừng ${params.adminName} đến với ${params.tenantName}. Đặt mật khẩu đăng nhập tại: ${actionLink}`;

    const sentRes = await sendEmailWithProvider(
      {
        to: params.adminEmail,
        fromName: sysEmail.fromName,
        fromEmail: sysEmail.fromEmail,
        replyTo: sysEmail.replyTo || undefined,
        subject,
        html,
        text,
      },
      sysEmail
    );

    if (sentRes.success) {
      return {
        sent: true,
        mode: "SUPABASE_INVITE_EMAIL",
        message: "Đã tạo tài khoản Supabase Auth và gửi email kích hoạt.",
      };
    }

    return {
      sent: false,
      mode: "MANUAL_PASSWORD_SETUP_REQUIRED",
      message: sentRes.errorMessage || "Chưa gửi được email kích hoạt qua cấu hình hệ thống.",
    };
  } catch (err: any) {
    return {
      sent: false,
      mode: "MANUAL_PASSWORD_SETUP_REQUIRED",
      message: err?.message || "Không thể khởi tạo tự động qua Supabase Admin.",
    };
  }
}

export async function createTenantWithAdmin(
  actorUserId: string,
  input: CreateTenantInput,
  ip?: string | null
) {
  const cleanName = input.name?.trim();
  const cleanAdminName = input.adminName?.trim();
  const cleanAdminEmail = input.adminEmail?.trim().toLowerCase();
  const plan = input.plan || "STANDARD";

  if (!cleanName || !cleanAdminName || !cleanAdminEmail) {
    throw createSuperError(
      "Tên tổ chức, tên Admin và email Admin là bắt buộc",
      422,
      "VALIDATION_ERROR"
    );
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanAdminEmail)) {
    throw createSuperError("Email Admin không đúng định dạng", 422, "INVALID_EMAIL");
  }

  if (!VALID_PLANS.includes(plan)) {
    throw createSuperError("Gói dịch vụ không hợp lệ", 422, "INVALID_PLAN");
  }

  let slug = input.slug ? slugifyTenant(input.slug) : slugifyTenant(cleanName);
  if (!slug) slug = `tenant-${Date.now()}`;

  const [existingSlug] = await db
    .select({ id: schema.tenants.id })
    .from(schema.tenants)
    .where(eq(schema.tenants.slug, slug))
    .limit(1);

  if (existingSlug) {
    if (input.slug) {
      throw createSuperError("Slug tổ chức này đã tồn tại", 409, "TENANT_SLUG_EXISTS");
    }
    slug = `${slug}-${Math.floor(1000 + Math.random() * 9000)}`;
  }

  const [existingUser] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.email, cleanAdminEmail))
    .limit(1);

  if (existingUser) {
    throw createSuperError("Email Admin đã tồn tại trên hệ thống", 409, "EMAIL_EXISTS");
  }

  let effectivePlanLimits: Partial<PlanLimits> | null = input.planLimits ? { ...input.planLimits } : null;
  if (effectivePlanLimits?.maxCustomDomainsPerEvent === undefined) {
    const allowCustomDomains =
      input.allowCustomDomains !== undefined
        ? Boolean(input.allowCustomDomains)
        : await getAllowNewTenantCustomDomains();
    const basePlanLimits = DEFAULT_PLAN_LIMITS[plan] || DEFAULT_PLAN_LIMITS.STANDARD;
    if (!allowCustomDomains) {
      effectivePlanLimits = { ...(effectivePlanLimits || {}), maxCustomDomainsPerEvent: 0 };
    } else if (basePlanLimits.maxCustomDomainsPerEvent === 0) {
      effectivePlanLimits = { ...(effectivePlanLimits || {}), maxCustomDomainsPerEvent: 1 };
    }
  }

  const created = await db.transaction(async (tx) => {
    const [tenant] = await tx
      .insert(schema.tenants)
      .values({
        name: cleanName,
        slug,
        status: "ACTIVE",
        plan,
        planLimits: effectivePlanLimits,
        brandConfig: {
          primaryColor: "#0A2969",
          secondaryColor: "#00D2D3",
          fontKey: "be-vietnam-pro",
        },
        createdBy: actorUserId,
      })
      .returning();

    const [adminUser] = await tx
      .insert(schema.users)
      .values({
        tenantId: tenant.id,
        name: cleanAdminName,
        email: cleanAdminEmail,
        role: "ADMIN",
        isActive: true,
      })
      .returning();

    return { tenant, adminUser };
  });

  await logAudit({
    tenantId: created.tenant.id,
    actorUserId,
    action: "tenant.create",
    entityType: "tenant",
    entityId: created.tenant.id,
    detail: {
      name: created.tenant.name,
      slug: created.tenant.slug,
      plan: created.tenant.plan,
      adminEmail: cleanAdminEmail,
    },
    ip,
  });

  invalidateHostCache();

  const inviteStatus = await provisionAdminInviteViaSystemEmail({
    tenantName: created.tenant.name,
    adminName: created.adminUser.name,
    adminEmail: created.adminUser.email,
    userId: created.adminUser.id,
  });

  const { limits } = await getTenantPlanLimits(created.tenant.id);

  return {
    tenant: {
      ...created.tenant,
      effectiveLimits: serializeLimits(limits),
    },
    adminUser: {
      id: created.adminUser.id,
      name: created.adminUser.name,
      email: created.adminUser.email,
      role: created.adminUser.role,
    },
    inviteStatus,
  };
}

export interface UpdateTenantInput {
  name?: string;
  status?: TenantStatusType;
  plan?: TenantPlanType;
  planLimits?: Partial<PlanLimits> | null;
}

export async function updateTenant(
  actorUserId: string,
  tenantId: string,
  input: UpdateTenantInput,
  ip?: string | null
) {
  const [existing] = await db
    .select()
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);

  if (!existing) {
    throw createSuperError("Tổ chức không tồn tại", 404, "TENANT_NOT_FOUND");
  }

  if (input.plan && !VALID_PLANS.includes(input.plan)) {
    throw createSuperError("Gói dịch vụ không hợp lệ", 422, "INVALID_PLAN");
  }

  if (input.status && !["ACTIVE", "SUSPENDED"].includes(input.status)) {
    throw createSuperError("Trạng thái tổ chức không hợp lệ", 422, "INVALID_STATUS");
  }

  const updateFields: Record<string, any> = {
    updatedAt: new Date().toISOString(),
  };

  if (input.name !== undefined) {
    const trimmed = input.name.trim();
    if (!trimmed) {
      throw createSuperError("Tên tổ chức không được để trống", 422, "VALIDATION_ERROR");
    }
    updateFields.name = trimmed;
  }
  if (input.status !== undefined) updateFields.status = input.status;
  if (input.plan !== undefined) updateFields.plan = input.plan;
  if (input.planLimits !== undefined) updateFields.planLimits = input.planLimits;

  const [updated] = await db
    .update(schema.tenants)
    .set(updateFields)
    .where(eq(schema.tenants.id, tenantId))
    .returning();

  // Record specific audit actions per §10.6 / §17.8
  if (input.status && input.status !== existing.status) {
    await logAudit({
      tenantId,
      actorUserId,
      action: input.status === "SUSPENDED" ? "tenant.suspend" : "tenant.activate",
      entityType: "tenant",
      entityId: tenantId,
      detail: {
        previousStatus: existing.status,
        newStatus: input.status,
      },
      ip,
    });
  }

  if (
    (input.plan && input.plan !== existing.plan) ||
    input.planLimits !== undefined
  ) {
    await logAudit({
      tenantId,
      actorUserId,
      action: "tenant.plan.change",
      entityType: "tenant",
      entityId: tenantId,
      detail: {
        previousPlan: existing.plan,
        newPlan: updated.plan,
        planLimits: updated.planLimits,
      },
      ip,
    });
  }

  if (
    (!input.status || input.status === existing.status) &&
    (!input.plan || input.plan === existing.plan) &&
    input.planLimits === undefined &&
    input.name !== undefined
  ) {
    await logAudit({
      tenantId,
      actorUserId,
      action: "tenant.update",
      entityType: "tenant",
      entityId: tenantId,
      detail: { name: updated.name },
      ip,
    });
  }

  invalidateHostCache();

  const { limits } = await getTenantPlanLimits(tenantId);
  return {
    ...updated,
    effectiveLimits: serializeLimits(limits),
  };
}

/**
 * API #22: Aggregated overview of a tenant (NO attendee PII, writes audit log per §10.6, §17.8).
 */
export async function getTenantOverview(
  actorUserId: string,
  tenantId: string,
  ip?: string | null
) {
  const [tenant] = await db
    .select()
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);

  if (!tenant) {
    throw createSuperError("Tổ chức không tồn tại", 404, "TENANT_NOT_FOUND");
  }

  const startOfMonth = new Date();
  startOfMonth.setUTCDate(1);
  startOfMonth.setUTCHours(0, 0, 0, 0);

  const [eventCounts] = await db
    .select({
      total: sql<number>`count(*)::int`,
      open: sql<number>`count(*) filter (where ${schema.events.status} = 'OPEN')::int`,
      draft: sql<number>`count(*) filter (where ${schema.events.status} = 'DRAFT')::int`,
      closed: sql<number>`count(*) filter (where ${schema.events.status} = 'CLOSED')::int`,
      archived: sql<number>`count(*) filter (where ${schema.events.status} = 'ARCHIVED')::int`,
    })
    .from(schema.events)
    .where(eq(schema.events.tenantId, tenantId));

  const [regCounts] = await db
    .select({
      total: sql<number>`count(*)::int`,
      registered: sql<number>`count(*) filter (where ${schema.registrations.status} in ('REGISTERED', 'CHECKED_IN'))::int`,
      checkedIn: sql<number>`count(*) filter (where ${schema.registrations.status} = 'CHECKED_IN')::int`,
      thisMonth: sql<number>`count(*) filter (where ${schema.registrations.createdAt} >= ${startOfMonth.toISOString()})::int`,
    })
    .from(schema.registrations)
    .where(eq(schema.registrations.tenantId, tenantId));

  const [userCounts] = await db
    .select({
      total: sql<number>`count(*)::int`,
      active: sql<number>`count(*) filter (where ${schema.users.isActive} = true)::int`,
    })
    .from(schema.users)
    .where(eq(schema.users.tenantId, tenantId));

  const domainRows = await db
    .select({
      id: schema.eventDomains.id,
      hostname: schema.eventDomains.hostname,
      type: schema.eventDomains.type,
      status: schema.eventDomains.status,
    })
    .from(schema.eventDomains)
    .where(eq(schema.eventDomains.tenantId, tenantId));

  const { limits } = await getTenantPlanLimits(tenantId);

  await logAudit({
    tenantId,
    actorUserId,
    action: "tenant.overview.view",
    entityType: "tenant",
    entityId: tenantId,
    detail: {
      eventsTotal: eventCounts?.total ?? 0,
      registrationsTotal: regCounts?.total ?? 0,
    },
    ip,
  });

  return {
    tenant: {
      id: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      status: tenant.status,
      plan: tenant.plan,
      planLimits: tenant.planLimits || null,
      effectiveLimits: serializeLimits(limits),
      createdAt: tenant.createdAt,
      updatedAt: tenant.updatedAt,
    },
    metrics: {
      events: eventCounts || { total: 0, open: 0, draft: 0, closed: 0, archived: 0 },
      registrations: regCounts || { total: 0, registered: 0, checkedIn: 0, thisMonth: 0 },
      users: userCounts || { total: 0, active: 0 },
      domainsCount: domainRows.length,
    },
    domains: domainRows,
  };
}

export async function getSystemEmailSettingsView() {
  const rows = await db
    .select()
    .from(schema.emailSettings)
    .where(eq(schema.emailSettings.scope, "SYSTEM"))
    .limit(1);

  let record = rows[0];
  if (!record) {
    const [created] = await db
      .insert(schema.emailSettings)
      .values({
        tenantId: null,
        scope: "SYSTEM",
        providerType: "SMTP",
        fromName: process.env.EMAIL_FALLBACK_FROM_NAME || "Picity Check-in Platform",
        fromEmail: process.env.EMAIL_FALLBACK_FROM_EMAIL || "no-reply@picity.vn",
        replyTo: process.env.EMAIL_FALLBACK_REPLY_TO || "support@picity.vn",
        invitationSubject: "Thiệp mời: {{eventName}} — Mã vé {{ticketCode}}",
        invitationBodyHtml: "<p>Thiệp mời tham dự sự kiện {{eventName}}</p>",
        reminderSubject: "Nhắc lịch: {{eventName}}",
        reminderBodyHtml: "<p>Nhắc lịch tham dự sự kiện {{eventName}}</p>",
      })
      .returning();
    record = created;
  }

  return {
    id: record.id,
    scope: record.scope,
    providerType: record.providerType,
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
    updatedAt: record.updatedAt,
  };
}

export async function updateSystemEmailSettings(
  actorUserId: string,
  input: {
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
  },
  ip?: string | null
) {
  const current = await getSystemEmailSettingsView();
  const updates: Record<string, any> = {
    updatedBy: actorUserId,
    updatedAt: new Date().toISOString(),
  };

  if (input.providerType !== undefined) updates.providerType = input.providerType;
  if (input.fromName !== undefined) updates.fromName = input.fromName.trim();
  if (input.fromEmail !== undefined) updates.fromEmail = input.fromEmail.trim();
  if (input.replyTo !== undefined) updates.replyTo = input.replyTo;
  if (input.smtpHost !== undefined) updates.smtpHost = input.smtpHost;
  if (input.smtpPort !== undefined) updates.smtpPort = input.smtpPort;
  if (input.smtpUser !== undefined) updates.smtpUser = input.smtpUser;
  if (input.smtpPass && input.smtpPass.trim()) {
    updates.smtpPassEncrypted = encryptSecret(input.smtpPass.trim());
  }
  if (input.apiKey && input.apiKey.trim()) {
    updates.apiKeyEncrypted = encryptSecret(input.apiKey.trim());
  }
  if (input.invitationSubject !== undefined) updates.invitationSubject = input.invitationSubject;
  if (input.invitationBodyHtml !== undefined) updates.invitationBodyHtml = input.invitationBodyHtml;
  if (input.reminderSubject !== undefined) updates.reminderSubject = input.reminderSubject;
  if (input.reminderBodyHtml !== undefined) updates.reminderBodyHtml = input.reminderBodyHtml;

  await db
    .update(schema.emailSettings)
    .set(updates)
    .where(eq(schema.emailSettings.id, current.id));

  await logAudit({
    tenantId: null,
    actorUserId,
    action: "system_email_settings.update",
    entityType: "email_settings",
    entityId: current.id,
    detail: {
      providerType: updates.providerType || current.providerType,
      fromEmail: updates.fromEmail || current.fromEmail,
    },
    ip,
  });

  return await getSystemEmailSettingsView();
}

export { DEFAULT_PLAN_LIMITS };
