import { and, desc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { logAudit } from "@/lib/audit/log";
import { encryptSecret } from "@/lib/crypto/encryption";
import { invalidateHostCache } from "@/lib/saas/host";
import {
  getInternalEventDefaultEmailConfig,
  getSystemSettings,
  invalidateSystemSettingsCache,
  updateSystemSettings,
} from "@/lib/super/system-settings";
import {
  normalizeAndValidateSmtpHostname,
  validateAllowedSmtpPort,
  validateSesEndpoint,
} from "@/lib/email/providers/smtp-security";
import {
  DEFAULT_FEATURE_FLAGS,
  getTenantPlanLimits,
  PlanLimits,
  resolveFeatureFlags,
  TenantFeatureFlags,
} from "@/lib/saas/limits";
import { getDefaultLimitsForPlan } from "@/lib/billing/plan-catalog";
import { getCatalogPlanByKey } from "@/lib/super/plans";
import * as XLSX from "xlsx";
import { normalizeAndValidateEmail, normalizePhone } from "@/lib/registration/validation";
import {
  adminResetTenantUserPassword,
  computeEffectiveInviteState,
  getTenantUserDetail,
  resendTenantUserInvite,
  unlockTenantUser,
  updateTenantUser,
} from "@/lib/admin/users";
import { sendPasswordResetEmail, sendUserInviteEmail } from "@/lib/auth/emails";
import { countUserActiveSessions, revokeAllTenantSessions, revokeAllUserSessions } from "@/lib/auth/sessions";
import { clearUserFailedLogins } from "@/lib/auth/lockout";

export type TenantPlanType = "INTERNAL" | "STANDARD" | "PREMIUM" | "CUSTOM";
export type TenantStatusType = "ACTIVE" | "SUSPENDED";
export type ExpiryAlertLevel = "EXPIRED" | "1D" | "7D" | "30D" | "NONE";

export const VALID_PLANS: TenantPlanType[] = ["INTERNAL", "STANDARD", "PREMIUM", "CUSTOM"];

const CUSTOM_DOMAIN_DEFAULT_ACTION = "system.config.custom_domains";
let cachedAllowNewTenantCustomDomains: boolean | null = null;

export async function getAllowNewTenantCustomDomains(): Promise<boolean> {
  if (cachedAllowNewTenantCustomDomains !== null) {
    return cachedAllowNewTenantCustomDomains;
  }

  try {
    const sys = await getSystemSettings();
    cachedAllowNewTenantCustomDomains = sys.saas.allowNewTenantCustomDomains;
    return cachedAllowNewTenantCustomDomains;
  } catch {
    return true;
  }
}

export async function setAllowNewTenantCustomDomains(
  actorUserId: string,
  allow: boolean,
  ip?: string | null
): Promise<boolean> {
  const nextVal = Boolean(allow);
  cachedAllowNewTenantCustomDomains = nextVal;

  await updateSystemSettings(
    actorUserId,
    { saas: { allowNewTenantCustomDomains: nextVal } },
    ip
  );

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
 * Returns start of current calendar month in Asia/Ho_Chi_Minh timezone (§10.6).
 */
export function getHoChiMinhMonthStartIso(nowDate = new Date()): string {
  const vnYearMonth = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
  }).format(nowDate);
  return new Date(`${vnYearMonth}-01T00:00:00+07:00`).toISOString();
}

/**
 * Computes plan expiry warning tier (30 / 7 / 1 day / expired) without auto-locking (§17.8, §17.11).
 */
export function computePlanExpiryAlert(planExpiresAt: string | null): {
  level: ExpiryAlertLevel;
  daysRemaining: number | null;
} {
  if (!planExpiresAt) {
    return { level: "NONE", daysRemaining: null };
  }
  const diffMs = new Date(planExpiresAt).getTime() - Date.now();
  const daysRemaining = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  if (diffMs <= 0) return { level: "EXPIRED", daysRemaining };
  if (daysRemaining <= 1) return { level: "1D", daysRemaining };
  if (daysRemaining <= 7) return { level: "7D", daysRemaining };
  if (daysRemaining <= 30) return { level: "30D", daysRemaining };
  return { level: "NONE", daysRemaining };
}

/**
 * Ensures at least one active SUPER_ADMIN remains in the system (§11, §10.6).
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
      "LAST_SUPER_ADMIN"
    );
  }
}

export interface ListTenantsQuery {
  search?: string;
  plan?: string;
  status?: string;
  createdThisMonth?: boolean;
  expiringSoon?: boolean;
  sortBy?: "createdAt" | "monthlyRegistrations";
  sortDir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

export async function listTenantsWithStats(query: ListTenantsQuery = {}) {
  const monthStartIso = getHoChiMinhMonthStartIso();
  const tenantRows = await db
    .select()
    .from(schema.tenants)
    .orderBy(desc(schema.tenants.createdAt));

  // Fetch creator names for drilldown
  const creatorIds = Array.from(
    new Set(tenantRows.map((t) => t.createdBy).filter((v): v is string => Boolean(v)))
  );
  const creatorMap = new Map<string, string>();
  if (creatorIds.length > 0) {
    const creators = await db
      .select({ id: schema.users.id, name: schema.users.name })
      .from(schema.users)
      .where(inArray(schema.users.id, creatorIds));
    for (const c of creators) creatorMap.set(c.id, c.name);
  }

  // Enrich each tenant with real aggregated usage metrics (Asia/Ho_Chi_Minh month)
  const enriched = [];
  for (const t of tenantRows) {
    const [eventStats] = await db
      .select({
        total: sql<number>`count(*) filter (where ${schema.events.status} <> 'DELETED')::int`,
        openCount: sql<number>`count(*) filter (where ${schema.events.status} = 'OPEN')::int`,
      })
      .from(schema.events)
      .where(eq(schema.events.tenantId, t.id));

    const [userStats] = await db
      .select({
        activeCount: sql<number>`count(*) filter (where ${schema.users.isActive} = true)::int`,
        totalCount: sql<number>`count(*)::int`,
        pendingCount: sql<number>`count(*) filter (where ${schema.users.inviteState} <> 'ACCEPTED')::int`,
      })
      .from(schema.users)
      .where(eq(schema.users.tenantId, t.id));

    const [regStats] = await db
      .select({
        total: sql<number>`count(*)::int`,
        thisMonth: sql<number>`count(*) filter (where ${schema.registrations.createdAt} >= ${monthStartIso}::timestamptz)::int`,
      })
      .from(schema.registrations)
      .where(eq(schema.registrations.tenantId, t.id));

    const [domainStats] = await db
      .select({
        activeOrPending: sql<number>`count(*) filter (where ${schema.eventDomains.status} <> 'DISABLED')::int`,
      })
      .from(schema.eventDomains)
      .where(eq(schema.eventDomains.tenantId, t.id));

    const { limits, planKey, featureFlags } = await getTenantPlanLimits(t.id);
    const expiryAlert = computePlanExpiryAlert(t.planExpiresAt);

    enriched.push({
      id: t.id,
      name: t.name,
      slug: t.slug,
      status: t.status as TenantStatusType,
      plan: t.plan as TenantPlanType,
      planKey,
      planLimits: t.planLimits || null,
      effectiveLimits: serializeLimits(limits),
      featureFlags,
      primaryDomain: t.primaryDomain,
      contactName: t.contactName,
      contactPhone: t.contactPhone,
      contactEmail: t.contactEmail,
      address: t.address,
      registrationSource: t.registrationSource,
      planStartedAt: t.planStartedAt,
      planExpiresAt: t.planExpiresAt,
      expiryAlert,
      allowCustomDomains: t.allowCustomDomains,
      maxCustomDomainsPerEvent: t.maxCustomDomainsPerEvent,
      suspendedAt: t.suspendedAt,
      suspendedBy: t.suspendedBy,
      suspendedReason: t.suspendedReason,
      createdBy: t.createdBy,
      createdByName: t.createdBy ? creatorMap.get(t.createdBy) ?? null : null,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
      stats: {
        eventsTotal: eventStats?.total ?? 0,
        openEvents: eventStats?.openCount ?? 0,
        usersActive: userStats?.activeCount ?? 0,
        usersTotal: userStats?.totalCount ?? 0,
        usersPendingInvite: userStats?.pendingCount ?? 0,
        registrationsTotal: regStats?.total ?? 0,
        registrationsThisMonth: regStats?.thisMonth ?? 0,
        customDomainsCount: domainStats?.activeOrPending ?? 0,
      },
    });
  }

  // Global KPI counters + alert counts (§10.6)
  const nowIso = new Date().toISOString();
  const [userAlertCounts] = await db
    .select({
      pendingInvites: sql<number>`count(*) filter (where ${schema.users.inviteState} <> 'ACCEPTED')::int`,
      tempLocked: sql<number>`count(*) filter (where ${schema.users.lockedUntilAt} IS NOT NULL AND ${schema.users.lockedUntilAt} > ${nowIso}::timestamptz)::int`,
    })
    .from(schema.users);

  const summary = {
    totalTenants: enriched.length,
    activeTenants: enriched.filter((t) => t.status === "ACTIVE").length,
    suspendedTenants: enriched.filter((t) => t.status === "SUSPENDED").length,
    newTenantsThisMonth: enriched.filter((t) => t.createdAt >= monthStartIso).length,
    expiringTenants: enriched.filter((t) => t.expiryAlert.level !== "NONE").length,
    pendingInviteUsersCount: userAlertCounts?.pendingInvites ?? 0,
    tempLockedUsersCount: userAlertCounts?.tempLocked ?? 0,
  };

  // Apply filters
  let filtered = enriched;
  const search = query.search?.trim().toLowerCase();
  if (search) {
    filtered = filtered.filter(
      (t) =>
        t.name.toLowerCase().includes(search) ||
        t.slug.toLowerCase().includes(search) ||
        (t.contactName && t.contactName.toLowerCase().includes(search)) ||
        (t.contactPhone && t.contactPhone.toLowerCase().includes(search)) ||
        (t.contactEmail && t.contactEmail.toLowerCase().includes(search))
    );
  }
  if (query.status && query.status !== "ALL") {
    filtered = filtered.filter((t) => t.status === query.status);
  }
  if (query.plan && query.plan !== "ALL") {
    filtered = filtered.filter((t) => t.plan === query.plan);
  }
  if (query.createdThisMonth) {
    filtered = filtered.filter((t) => t.createdAt >= monthStartIso);
  }
  if (query.expiringSoon) {
    filtered = filtered.filter((t) => t.expiryAlert.level !== "NONE");
  }

  // Sort
  const sortBy = query.sortBy === "monthlyRegistrations" ? "monthlyRegistrations" : "createdAt";
  const sortDir = query.sortDir === "asc" ? 1 : -1;
  filtered.sort((a, b) => {
    if (sortBy === "monthlyRegistrations") {
      return (a.stats.registrationsThisMonth - b.stats.registrationsThisMonth) * sortDir;
    }
    return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * sortDir;
  });

  // Pagination (default 20/page per API #21)
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 20));
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(totalPages, Math.max(1, Number(query.page) || 1));
  const items = filtered.slice((page - 1) * pageSize, page * pageSize);

  return {
    items,
    total,
    page,
    pageSize,
    totalPages,
    summary,
  };
}

/**
 * Clickable KPI alert drilldowns for Super Admin Console (§10.6, §11.1):
 * lists users with PENDING/EXPIRED/FAILED invites or temporary brute-force locks.
 */
export async function listSuperAlertUsers(kind: "pending" | "locked") {
  const nowIso = new Date().toISOString();
  const rows = await db
    .select({
      id: schema.users.id,
      tenantId: schema.users.tenantId,
      tenantName: schema.tenants.name,
      tenantSlug: schema.tenants.slug,
      name: schema.users.name,
      email: schema.users.email,
      phone: schema.users.phone,
      role: schema.users.role,
      isActive: schema.users.isActive,
      inviteState: schema.users.inviteState,
      inviteExpiresAt: schema.users.inviteExpiresAt,
      failedLoginCount: schema.users.failedLoginCount,
      lockedUntilAt: schema.users.lockedUntilAt,
      lastLoginAt: schema.users.lastLoginAt,
    })
    .from(schema.users)
    .leftJoin(schema.tenants, eq(schema.users.tenantId, schema.tenants.id))
    .where(
      kind === "pending"
        ? ne(schema.users.inviteState, "ACCEPTED")
        : sql`${schema.users.lockedUntilAt} IS NOT NULL AND ${schema.users.lockedUntilAt} > ${nowIso}::timestamptz`
    )
    .orderBy(desc(schema.users.createdAt))
    .limit(100);

  return rows.map((r) => ({
    ...r,
    inviteState: computeEffectiveInviteState(r.inviteState, r.inviteExpiresAt),
  }));
}

export interface CreateTenantInput {
  name: string;
  slug?: string;
  plan?: TenantPlanType;
  planKey?: string;
  planLimits?: Partial<PlanLimits> | null;
  featureFlags?: Partial<TenantFeatureFlags>;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  address?: string | null;
  notes?: string | null;
  registrationSource?: string;
  planStartedAt?: string | null;
  planExpiresAt?: string | null;
  allowCustomDomains?: boolean;
  maxCustomDomainsPerEvent?: number | null;
  adminName: string;
  adminEmail: string;
}

export async function createTenantWithAdmin(
  actorUserId: string,
  input: CreateTenantInput,
  ip?: string | null
) {
  const cleanName = input.name?.trim();
  const cleanContactName = input.contactName?.trim();
  const cleanContactPhoneRaw = input.contactPhone?.trim();
  const cleanContactEmailRaw = input.contactEmail?.trim();
  const cleanAdminName = input.adminName?.trim();
  const cleanAdminEmail = input.adminEmail?.trim().toLowerCase();
  const requestedPlanKey = (input.planKey || input.plan || "STANDARD").trim().toUpperCase();
  if (!VALID_PLANS.includes(requestedPlanKey as TenantPlanType)) {
    throw createSuperError("Gói dịch vụ chỉ nhận INTERNAL, STANDARD, PREMIUM hoặc CUSTOM.", 422, "INVALID_PLAN");
  }
  let plan: TenantPlanType = requestedPlanKey as TenantPlanType;
  let resolvedPlanKey = requestedPlanKey;

  if (
    !cleanName ||
    cleanName.length < 2 ||
    cleanName.length > 150 ||
    !cleanContactName ||
    !cleanContactPhoneRaw ||
    !cleanContactEmailRaw ||
    !cleanAdminName ||
    !cleanAdminEmail
  ) {
    throw createSuperError(
      "Vui lòng nhập đầy đủ Tên tổ chức, Người liên hệ, SĐT liên hệ, Email liên hệ và Tên/Email Admin đầu tiên.",
      422,
      "VALIDATION_ERROR"
    );
  }

  const phoneCheck = normalizePhone(cleanContactPhoneRaw);
  if (!phoneCheck.valid) {
    throw createSuperError(
      "Số điện thoại liên hệ phải là 10 chữ số Việt Nam (bắt đầu bằng 0).",
      422,
      "VALIDATION_ERROR"
    );
  }

  const contactEmailCheck = normalizeAndValidateEmail(cleanContactEmailRaw);
  if (!contactEmailCheck.valid) {
    throw createSuperError("Email liên hệ không đúng định dạng.", 422, "VALIDATION_ERROR");
  }

  const adminEmailCheck = normalizeAndValidateEmail(cleanAdminEmail);
  if (!adminEmailCheck.valid) {
    throw createSuperError("Email Admin đầu tiên không đúng định dạng.", 422, "VALIDATION_ERROR");
  }

  const catalogPlan = await getCatalogPlanByKey(requestedPlanKey).catch(() => null);
  if (catalogPlan) {
    if (!catalogPlan.isActive) {
      throw createSuperError(
        `Gói dịch vụ "${catalogPlan.name}" đã ngừng cung cấp cho tổ chức mới.`,
        422,
        "PLAN_INACTIVE"
      );
    }
    resolvedPlanKey = catalogPlan.key;
    plan = VALID_PLANS.includes(catalogPlan.key as TenantPlanType)
      ? (catalogPlan.key as TenantPlanType)
      : "CUSTOM";
  } else if (!VALID_PLANS.includes(requestedPlanKey as TenantPlanType)) {
    throw createSuperError("Gói dịch vụ không hợp lệ.", 422, "INVALID_PLAN");
  }

  const source = (input.registrationSource || "MANUAL").trim().toUpperCase();
  if (source !== "MANUAL") {
    throw createSuperError(
      "Phase 1 chỉ hỗ trợ nguồn đăng ký MANUAL (do Super Admin tạo).",
      422,
      "VALIDATION_ERROR"
    );
  }

  let slug = input.slug ? slugifyTenant(input.slug) : slugifyTenant(cleanName);
  if (input.slug) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 3 || slug.length > 100) {
      throw createSuperError(
        "Slug tổ chức phải dạng kebab-case (chữ thường, số, dấu gạch ngang), 3–100 ký tự.",
        422,
        "VALIDATION_ERROR"
      );
    }
  } else {
    if (!slug || slug.length < 3) slug = `tenant-${Date.now()}`;
  }

  const [existingSlug] = await db
    .select({ id: schema.tenants.id })
    .from(schema.tenants)
    .where(eq(schema.tenants.slug, slug))
    .limit(1);

  if (existingSlug) {
    if (input.slug) {
      throw createSuperError("Slug tổ chức này đã tồn tại.", 409, "TENANT_SLUG_TAKEN");
    }
    slug = `${slug}-${Math.floor(1000 + Math.random() * 9000)}`;
  }

  const [existingUser] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.email, adminEmailCheck.normalized))
    .limit(1);

  if (existingUser) {
    throw createSuperError(
      "Email Admin đã thuộc về một tài khoản khác trên hệ thống.",
      409,
      "ADMIN_EMAIL_TAKEN"
    );
  }

  const defaultAllowCustomDomains = await getAllowNewTenantCustomDomains();
  const effectiveAllowCustomDomains =
    input.allowCustomDomains !== undefined
      ? Boolean(input.allowCustomDomains)
      : defaultAllowCustomDomains;

  let effectivePlanLimits: Partial<PlanLimits> | null = input.planLimits
    ? { ...input.planLimits }
    : null;
  if (effectivePlanLimits?.maxCustomDomainsPerEvent === undefined) {
    const basePlanLimits = catalogPlan
      ? {
          maxOpenEvents: catalogPlan.maxOpenEvents ?? Infinity,
          maxRegistrationsPerEvent: catalogPlan.maxRegistrationsPerEvent ?? Infinity,
          maxCustomDomainsPerEvent: catalogPlan.maxCustomDomainsPerEvent ?? Infinity,
          maxUsers: catalogPlan.maxUsers ?? Infinity,
        }
      : getDefaultLimitsForPlan(plan);
    if (!effectiveAllowCustomDomains) {
      effectivePlanLimits = { ...(effectivePlanLimits || {}), maxCustomDomainsPerEvent: 0 };
    } else if (basePlanLimits.maxCustomDomainsPerEvent === 0) {
      effectivePlanLimits = { ...(effectivePlanLimits || {}), maxCustomDomainsPerEvent: 1 };
    }
  }

  const resolvedFlags = resolveFeatureFlags({
    ...DEFAULT_FEATURE_FLAGS,
    ...(input.featureFlags || {}),
  });

  const created = await db.transaction(async (tx) => {
    const [tenant] = await tx
      .insert(schema.tenants)
      .values({
        name: cleanName,
        slug,
        status: "ACTIVE",
        plan,
        planKey: resolvedPlanKey,
        planLimits: effectivePlanLimits,
        featureFlags: resolvedFlags,
        contactName: cleanContactName,
        contactPhone: phoneCheck.normalized,
        contactEmail: contactEmailCheck.normalized,
        address: input.address?.trim() || null,
        notes: input.notes?.trim() || null,
        registrationSource: "MANUAL",
        planStartedAt: input.planStartedAt || new Date().toISOString(),
        planExpiresAt: input.planExpiresAt || null,
        allowCustomDomains: effectiveAllowCustomDomains,
        maxCustomDomainsPerEvent:
          input.maxCustomDomainsPerEvent !== undefined && input.maxCustomDomainsPerEvent !== null
            ? Math.max(0, Math.floor(Number(input.maxCustomDomainsPerEvent)))
            : effectivePlanLimits?.maxCustomDomainsPerEvent ?? null,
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
        email: adminEmailCheck.normalized,
        role: "ADMIN",
        isActive: false,
        inviteState: "PENDING",
        createdBy: actorUserId,
      })
      .returning();

    return { tenant, adminUser };
  });

  const inviteStatus = await sendUserInviteEmail({
    userId: created.adminUser.id,
    name: created.adminUser.name,
    email: created.adminUser.email,
    authUserId: created.adminUser.authUserId,
    tenantName: created.tenant.name,
    actorUserId,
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
      contactName: created.tenant.contactName,
      contactPhone: created.tenant.contactPhone,
      contactEmail: created.tenant.contactEmail,
      adminEmail: adminEmailCheck.normalized,
      inviteSent: inviteStatus.sent,
      inviteState: inviteStatus.inviteState,
    },
    ip,
  });

  invalidateHostCache();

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
      isActive: created.adminUser.isActive,
      inviteState: inviteStatus.inviteState,
      inviteExpiresAt: inviteStatus.expiresAt,
    },
    inviteStatus,
  };
}

export interface UpdateTenantInput {
  name?: string;
  slug?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  address?: string | null;
  notes?: string | null;
  planStartedAt?: string | null;
  planExpiresAt?: string | null;
  allowCustomDomains?: boolean;
  maxCustomDomainsPerEvent?: number | null;
  status?: TenantStatusType;
  suspendedReason?: string;
  plan?: TenantPlanType;
  planKey?: string;
  planLimits?: Partial<PlanLimits> | null;
  featureFlags?: Partial<TenantFeatureFlags>;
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

  let nextCatalogPlanKey: string | undefined;
  let nextMappedPlan: TenantPlanType | undefined = input.plan;
  if (input.planKey !== undefined && input.planKey !== null) {
    const cleanKey = input.planKey.trim().toUpperCase();
    if (!VALID_PLANS.includes(cleanKey as TenantPlanType)) {
      throw createSuperError("Gói dịch vụ chỉ nhận INTERNAL, STANDARD, PREMIUM hoặc CUSTOM.", 422, "INVALID_PLAN");
    }
    nextCatalogPlanKey = cleanKey;
    nextMappedPlan = cleanKey as TenantPlanType;
  } else if (input.plan && !VALID_PLANS.includes(input.plan)) {
    throw createSuperError("Gói dịch vụ không hợp lệ", 422, "INVALID_PLAN");
  } else if (input.plan) {
    nextCatalogPlanKey = input.plan;
  }

  if (input.status && !["ACTIVE", "SUSPENDED"].includes(input.status)) {
    throw createSuperError("Trạng thái tổ chức không hợp lệ", 422, "INVALID_STATUS");
  }

  // Suspend requires mandatory suspendedReason (§17.8)
  if (input.status === "SUSPENDED" && existing.status !== "SUSPENDED") {
    if (!input.suspendedReason || !input.suspendedReason.trim()) {
      throw createSuperError(
        "Vui lòng nhập lý do tạm khoá tổ chức.",
        422,
        "SUSPENDED_REASON_REQUIRED"
      );
    }
  }

  const updateFields: Record<string, any> = {
    updatedAt: new Date().toISOString(),
  };

  if (input.name !== undefined) {
    const trimmed = input.name.trim();
    if (trimmed.length < 2 || trimmed.length > 150) {
      throw createSuperError("Tên tổ chức phải từ 2 đến 150 ký tự.", 422, "VALIDATION_ERROR");
    }
    updateFields.name = trimmed;
  }

  if (input.slug !== undefined) {
    const cleanSlug = slugifyTenant(input.slug);
    if (cleanSlug !== existing.slug) {
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug) || cleanSlug.length < 3 || cleanSlug.length > 100) {
        throw createSuperError(
          "Slug tổ chức phải dạng kebab-case, 3–100 ký tự.",
          422,
          "VALIDATION_ERROR"
        );
      }

      const [openEvent] = await db
        .select({ id: schema.events.id })
        .from(schema.events)
        .where(and(eq(schema.events.tenantId, tenantId), eq(schema.events.status, "OPEN")))
        .limit(1);

      if (openEvent) {
        throw createSuperError(
          "Không thể đổi slug khi tổ chức đã có sự kiện đang OPEN.",
          422,
          "SLUG_LOCKED"
        );
      }

      const [slugTaken] = await db
        .select({ id: schema.tenants.id })
        .from(schema.tenants)
        .where(and(eq(schema.tenants.slug, cleanSlug), ne(schema.tenants.id, tenantId)))
        .limit(1);

      if (slugTaken) {
        throw createSuperError("Slug tổ chức này đã tồn tại.", 409, "TENANT_SLUG_TAKEN");
      }

      updateFields.slug = cleanSlug;
    }
  }

  if (input.contactName !== undefined) {
    const clean = input.contactName.trim();
    if (!clean) {
      throw createSuperError("Tên người liên hệ không được để trống.", 422, "VALIDATION_ERROR");
    }
    updateFields.contactName = clean;
  }

  if (input.contactPhone !== undefined) {
    const phoneCheck = normalizePhone(input.contactPhone.trim());
    if (!phoneCheck.valid) {
      throw createSuperError(
        "Số điện thoại liên hệ phải là 10 chữ số Việt Nam (bắt đầu bằng 0).",
        422,
        "VALIDATION_ERROR"
      );
    }
    updateFields.contactPhone = phoneCheck.normalized;
  }

  if (input.contactEmail !== undefined) {
    const emailCheck = normalizeAndValidateEmail(input.contactEmail.trim());
    if (!emailCheck.valid) {
      throw createSuperError("Email liên hệ không đúng định dạng.", 422, "VALIDATION_ERROR");
    }
    updateFields.contactEmail = emailCheck.normalized;
  }

  if (input.address !== undefined) updateFields.address = input.address?.trim() || null;
  if (input.notes !== undefined) updateFields.notes = input.notes?.trim() || null;
  if (input.planStartedAt !== undefined) updateFields.planStartedAt = input.planStartedAt || null;
  if (input.planExpiresAt !== undefined) updateFields.planExpiresAt = input.planExpiresAt || null;
  if (input.allowCustomDomains !== undefined) {
    updateFields.allowCustomDomains = Boolean(input.allowCustomDomains);
  }
  if (input.maxCustomDomainsPerEvent !== undefined) {
    updateFields.maxCustomDomainsPerEvent =
      input.maxCustomDomainsPerEvent === null
        ? null
        : Math.max(0, Math.floor(Number(input.maxCustomDomainsPerEvent)));
  }
  if (nextMappedPlan !== undefined) updateFields.plan = nextMappedPlan;
  if (nextCatalogPlanKey !== undefined) updateFields.planKey = nextCatalogPlanKey;
  if (input.featureFlags !== undefined || input.allowCustomDomains !== undefined) {
    const beforeFlags = resolveFeatureFlags(existing.featureFlags);
    const mergedFlags = {
      ...beforeFlags,
      ...(input.featureFlags || {}),
    };
    if (
      input.allowCustomDomains !== undefined &&
      input.featureFlags?.customDomainsEnabled === undefined
    ) {
      mergedFlags.customDomainsEnabled = Boolean(input.allowCustomDomains);
    }
    if (
      input.featureFlags?.customDomainsEnabled !== undefined &&
      input.allowCustomDomains === undefined
    ) {
      updateFields.allowCustomDomains = Boolean(input.featureFlags.customDomainsEnabled);
    }
    updateFields.featureFlags = resolveFeatureFlags(mergedFlags);
  }
  if (input.planLimits !== undefined) {
    updateFields.planLimits = input.planLimits;
    if (
      input.planLimits?.maxCustomDomainsPerEvent !== undefined &&
      input.maxCustomDomainsPerEvent === undefined
    ) {
      const syncedMax = Math.max(0, Math.floor(Number(input.planLimits.maxCustomDomainsPerEvent)));
      updateFields.maxCustomDomainsPerEvent = syncedMax;
      if (syncedMax > 0 && input.allowCustomDomains === undefined) {
        updateFields.allowCustomDomains = true;
      }
    }
  }

  if (input.status !== undefined) {
    updateFields.status = input.status;
    if (input.status === "SUSPENDED" && existing.status !== "SUSPENDED") {
      updateFields.suspendedAt = new Date().toISOString();
      updateFields.suspendedBy = actorUserId;
      updateFields.suspendedReason = input.suspendedReason!.trim();
    }
    // Note (§9.1): When reactivating (ACTIVE), keep suspendedAt/By/Reason history intact!
  }

  const [updated] = await db
    .update(schema.tenants)
    .set(updateFields)
    .where(eq(schema.tenants.id, tenantId))
    .returning();

  if (updateFields.featureFlags) {
    const nowIso = updateFields.updatedAt;
    for (const [fKey, fVal] of Object.entries(updateFields.featureFlags as TenantFeatureFlags)) {
      const [existingFlag] = await db
        .select({ id: schema.featureFlags.id })
        .from(schema.featureFlags)
        .where(
          and(
            eq(schema.featureFlags.tenantId, tenantId),
            eq(schema.featureFlags.featureKey, fKey)
          )
        )
        .limit(1);
      if (existingFlag) {
        await db
          .update(schema.featureFlags)
          .set({ enabled: Boolean(fVal), updatedBy: actorUserId, updatedAt: nowIso })
          .where(eq(schema.featureFlags.id, existingFlag.id));
      } else {
        await db.insert(schema.featureFlags).values({
          tenantId,
          featureKey: fKey,
          enabled: Boolean(fVal),
          updatedBy: actorUserId,
          updatedAt: nowIso,
        });
      }
    }
  }

  // Immediate session revocation when suspended (§17.8, §12.3)
  let revokedSessionsCount = 0;
  if (input.status === "SUSPENDED" && existing.status !== "SUSPENDED") {
    revokedSessionsCount = await revokeAllTenantSessions(tenantId, "TENANT_SUSPENDED");
  }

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
        reason: input.suspendedReason?.trim() || updated.suspendedReason || null,
        revokedSessionsCount,
      },
      ip,
    });
  }

  if (
    (input.plan && input.plan !== existing.plan) ||
    (nextCatalogPlanKey && nextCatalogPlanKey !== (existing.planKey || existing.plan)) ||
    input.planLimits !== undefined ||
    input.planExpiresAt !== undefined ||
    input.allowCustomDomains !== undefined ||
    input.maxCustomDomainsPerEvent !== undefined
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
        previousPlanKey: existing.planKey || existing.plan,
        newPlanKey: updated.planKey || updated.plan,
        previousLimits: existing.planLimits,
        newLimits: updated.planLimits,
        previousExpiresAt: existing.planExpiresAt,
        newExpiresAt: updated.planExpiresAt,
        allowCustomDomains: updated.allowCustomDomains,
        maxCustomDomainsPerEvent: updated.maxCustomDomainsPerEvent,
      },
      ip,
    });
  }

  if (input.featureFlags !== undefined) {
    await logAudit({
      tenantId,
      actorUserId,
      action: "tenant.feature_flags.update",
      entityType: "tenant",
      entityId: tenantId,
      detail: {
        before: resolveFeatureFlags(existing.featureFlags),
        after: resolveFeatureFlags(updated.featureFlags),
      },
      ip,
    });
  }

  const profileChangedKeys = (
    ["name", "slug", "contactName", "contactPhone", "contactEmail", "address", "notes"] as const
  ).filter((k) => input[k] !== undefined && updated[k] !== existing[k]);

  if (profileChangedKeys.length > 0) {
    await logAudit({
      tenantId,
      actorUserId,
      action: "tenant.update",
      entityType: "tenant",
      entityId: tenantId,
      detail: {
        changedFields: profileChangedKeys,
        before: Object.fromEntries(profileChangedKeys.map((k) => [k, existing[k]])),
        after: Object.fromEntries(profileChangedKeys.map((k) => [k, updated[k]])),
      },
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
 * Re-sends 48h invite link for the tenant's first/specified unaccepted Admin (§17.8).
 */
export async function resendTenantAdminInvite(
  actorUserId: string,
  tenantId: string,
  targetUserId?: string,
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

  const targetRows = await db
    .select()
    .from(schema.users)
    .where(
      targetUserId
        ? and(eq(schema.users.tenantId, tenantId), eq(schema.users.id, targetUserId))
        : and(eq(schema.users.tenantId, tenantId), eq(schema.users.role, "ADMIN"))
    )
    .orderBy(schema.users.createdAt)
    .limit(5);

  const targetUser =
    targetRows.find((u) => u.inviteState !== "ACCEPTED") || targetRows[0];

  if (!targetUser) {
    throw createSuperError("Không tìm thấy tài khoản Admin của tổ chức.", 404, "USER_NOT_FOUND");
  }
  if (targetUser.inviteState === "ACCEPTED") {
    throw createSuperError(
      "Tài khoản Admin này đã đặt mật khẩu. Hãy dùng Đặt lại mật khẩu.",
      422,
      "ALREADY_ACCEPTED"
    );
  }

  const inviteStatus = await sendUserInviteEmail({
    userId: targetUser.id,
    name: targetUser.name,
    email: targetUser.email,
    authUserId: targetUser.authUserId,
    tenantName: tenant.name,
    actorUserId,
  });

  await logAudit({
    tenantId,
    actorUserId,
    action: "tenant.invite.resend",
    entityType: "user",
    entityId: targetUser.id,
    detail: {
      email: targetUser.email,
      sent: inviteStatus.sent,
      inviteState: inviteStatus.inviteState,
    },
    ip,
  });

  return {
    userId: targetUser.id,
    email: targetUser.email,
    inviteStatus,
  };
}

/**
 * API #22: Full 4-block aggregated overview of a tenant (NO attendee PII, §10.6, §17.8).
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

  const monthStartIso = getHoChiMinhMonthStartIso();

  const [eventCounts] = await db
    .select({
      total: sql<number>`count(*) filter (where ${schema.events.status} <> 'DELETED')::int`,
      open: sql<number>`count(*) filter (where ${schema.events.status} = 'OPEN')::int`,
      draft: sql<number>`count(*) filter (where ${schema.events.status} = 'DRAFT')::int`,
      closed: sql<number>`count(*) filter (where ${schema.events.status} = 'CLOSED')::int`,
      archived: sql<number>`count(*) filter (where ${schema.events.status} = 'ARCHIVED')::int`,
      deleted: sql<number>`count(*) filter (where ${schema.events.status} = 'DELETED')::int`,
    })
    .from(schema.events)
    .where(eq(schema.events.tenantId, tenantId));

  const [regCounts] = await db
    .select({
      total: sql<number>`count(*)::int`,
      registered: sql<number>`count(*) filter (where ${schema.registrations.status} in ('REGISTERED', 'CHECKED_IN'))::int`,
      checkedIn: sql<number>`count(*) filter (where ${schema.registrations.status} = 'CHECKED_IN')::int`,
      thisMonth: sql<number>`count(*) filter (where ${schema.registrations.createdAt} >= ${monthStartIso}::timestamptz)::int`,
    })
    .from(schema.registrations)
    .where(eq(schema.registrations.tenantId, tenantId));

  const [emailMonthCounts] = await db
    .select({
      sent: sql<number>`count(*) filter (where ${schema.emailLogs.status} = 'SENT' AND ${schema.emailLogs.createdAt} >= ${monthStartIso}::timestamptz)::int`,
      failed: sql<number>`count(*) filter (where ${schema.emailLogs.status} in ('FAILED', 'BOUNCED') AND ${schema.emailLogs.createdAt} >= ${monthStartIso}::timestamptz)::int`,
    })
    .from(schema.emailLogs)
    .where(eq(schema.emailLogs.tenantId, tenantId));

  const tenantUsersRaw = await db
    .select({
      id: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
      phone: schema.users.phone,
      role: schema.users.role,
      isActive: schema.users.isActive,
      inviteState: schema.users.inviteState,
      inviteExpiresAt: schema.users.inviteExpiresAt,
      mustChangePassword: schema.users.mustChangePassword,
      lockedUntilAt: schema.users.lockedUntilAt,
      lastLoginAt: schema.users.lastLoginAt,
      createdAt: schema.users.createdAt,
    })
    .from(schema.users)
    .where(eq(schema.users.tenantId, tenantId))
    .orderBy(schema.users.createdAt);

  const users = tenantUsersRaw.map((u) => ({
    ...u,
    inviteState: computeEffectiveInviteState(u.inviteState, u.inviteExpiresAt),
    lockedUntilAt:
      u.lockedUntilAt && new Date(u.lockedUntilAt).getTime() > Date.now()
        ? u.lockedUntilAt
        : null,
  }));

  const domainRows = await db
    .select({
      id: schema.eventDomains.id,
      hostname: schema.eventDomains.hostname,
      type: schema.eventDomains.type,
      status: schema.eventDomains.status,
      sslStatus: schema.eventDomains.sslStatus,
      isPrimary: schema.eventDomains.isPrimary,
      lastError: schema.eventDomains.lastError,
    })
    .from(schema.eventDomains)
    .where(eq(schema.eventDomains.tenantId, tenantId));

  const tenantAudits = await logAuditSafeFetch(tenantId);
  const planHistory = tenantAudits
    .filter((a) => a.action === "tenant.plan.change")
    .map((a) => ({
      id: a.id,
      createdAt: a.createdAt,
      actorName: a.actorName,
      actorEmail: a.actorEmail,
      detail: a.detail,
    }));

  const { limits, planKey, featureFlags } = await getTenantPlanLimits(tenantId);
  const registeredCount = regCounts?.registered ?? 0;
  const checkedInCount = regCounts?.checkedIn ?? 0;
  const attendanceRatePct =
    registeredCount > 0 ? Math.round((checkedInCount / registeredCount) * 1000) / 10 : null;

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
      planKey,
      planLimits: tenant.planLimits || null,
      effectiveLimits: serializeLimits(limits),
      featureFlags,
      primaryDomain: tenant.primaryDomain,
      contactName: tenant.contactName,
      contactPhone: tenant.contactPhone,
      contactEmail: tenant.contactEmail,
      address: tenant.address,
      notes: tenant.notes,
      registrationSource: tenant.registrationSource,
      planStartedAt: tenant.planStartedAt,
      planExpiresAt: tenant.planExpiresAt,
      expiryAlert: computePlanExpiryAlert(tenant.planExpiresAt),
      allowCustomDomains: tenant.allowCustomDomains,
      maxCustomDomainsPerEvent: tenant.maxCustomDomainsPerEvent,
      suspendedAt: tenant.suspendedAt,
      suspendedBy: tenant.suspendedBy,
      suspendedReason: tenant.suspendedReason,
      hasOpenEvents: (eventCounts?.open ?? 0) > 0,
      createdAt: tenant.createdAt,
      updatedAt: tenant.updatedAt,
    },
    planHistory,
    metrics: {
      events: eventCounts || { total: 0, open: 0, draft: 0, closed: 0, archived: 0 },
      registrations: {
        ...(regCounts || { total: 0, registered: 0, checkedIn: 0, thisMonth: 0 }),
        attendanceRatePct,
      },
      emailThisMonth: emailMonthCounts || { sent: 0, failed: 0 },
      users: {
        total: users.length,
        active: users.filter((u) => u.isActive).length,
      },
      domainsCount: domainRows.length,
    },
    domains: domainRows,
    users,
    auditLogs: tenantAudits,
  };
}

async function logAuditSafeFetch(tenantId: string) {
  return await db
    .select({
      id: schema.auditLogs.id,
      action: schema.auditLogs.action,
      entityType: schema.auditLogs.entityType,
      entityId: schema.auditLogs.entityId,
      detail: schema.auditLogs.detail,
      ip: schema.auditLogs.ip,
      createdAt: schema.auditLogs.createdAt,
      actorName: schema.users.name,
      actorEmail: schema.users.email,
    })
    .from(schema.auditLogs)
    .leftJoin(schema.users, eq(schema.auditLogs.actorUserId, schema.users.id))
    .where(eq(schema.auditLogs.tenantId, tenantId))
    .orderBy(desc(schema.auditLogs.createdAt))
    .limit(50);
}

/**
 * Super Admin user detail & audit drilldown for any tenant's user (§10.6, §11.1).
 */
export async function getSuperTenantUserDetail(
  actorUserId: string,
  tenantId: string,
  targetUserId: string,
  ip?: string | null
) {
  const detail = await getTenantUserDetail(tenantId, targetUserId);
  await logAudit({
    tenantId,
    actorUserId,
    action: "super.tenant_user.view",
    entityType: "user",
    entityId: targetUserId,
    ip,
  });
  return detail;
}

/**
 * Super Admin interventions on a tenant user: resend-invite, reset-password, unlock, lock/activate (§10.6, §11.1).
 */
export async function superHandleTenantUserAction(
  actorUserId: string,
  tenantId: string,
  targetUserId: string,
  action: "resend-invite" | "reset-password" | "unlock" | "lock" | "activate"
) {
  if (action === "resend-invite") {
    return await resendTenantUserInvite(tenantId, actorUserId, targetUserId);
  }
  if (action === "reset-password") {
    return await adminResetTenantUserPassword(tenantId, actorUserId, targetUserId);
  }
  if (action === "unlock") {
    return await unlockTenantUser(tenantId, actorUserId, targetUserId);
  }
  return await updateTenantUser(tenantId, actorUserId, targetUserId, {
    isActive: action === "activate",
  });
}

// -----------------------------------------------------------------------------
// API #34: Super Admin Account Management (§10.6, §11)
// -----------------------------------------------------------------------------

export async function listSuperAdmins() {
  const rows = await db
    .select({
      id: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
      phone: schema.users.phone,
      isActive: schema.users.isActive,
      inviteState: schema.users.inviteState,
      inviteExpiresAt: schema.users.inviteExpiresAt,
      lockedUntilAt: schema.users.lockedUntilAt,
      lastLoginAt: schema.users.lastLoginAt,
      createdAt: schema.users.createdAt,
    })
    .from(schema.users)
    .where(eq(schema.users.role, "SUPER_ADMIN"))
    .orderBy(schema.users.createdAt);

  const enriched = [];
  for (const r of rows) {
    const activeSessionsCount = await countUserActiveSessions(r.id);
    enriched.push({
      ...r,
      inviteState: computeEffectiveInviteState(r.inviteState, r.inviteExpiresAt),
      lockedUntilAt:
        r.lockedUntilAt && new Date(r.lockedUntilAt).getTime() > Date.now()
          ? r.lockedUntilAt
          : null,
      activeSessionsCount,
    });
  }
  return enriched;
}

export async function createSuperAdmin(
  actorUserId: string,
  input: { name: string; email: string; phone?: string | null },
  ip?: string | null
) {
  const cleanName = input.name?.trim();
  const emailCheck = normalizeAndValidateEmail(input.email || "");
  if (!cleanName || !emailCheck.valid) {
    throw createSuperError("Vui lòng nhập đầy đủ tên và email hợp lệ.", 422, "VALIDATION_ERROR");
  }

  let normalizedPhone: string | null = null;
  if (input.phone && input.phone.trim()) {
    const phoneCheck = normalizePhone(input.phone.trim());
    if (!phoneCheck.valid) {
      throw createSuperError("Số điện thoại không hợp lệ.", 422, "VALIDATION_ERROR");
    }
    normalizedPhone = phoneCheck.normalized;
  }

  const [existing] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.email, emailCheck.normalized))
    .limit(1);

  if (existing) {
    throw createSuperError("Email này đã tồn tại trên hệ thống.", 409, "USER_EMAIL_TAKEN");
  }

  const [created] = await db
    .insert(schema.users)
    .values({
      tenantId: null,
      name: cleanName,
      email: emailCheck.normalized,
      phone: normalizedPhone,
      role: "SUPER_ADMIN",
      isActive: false,
      inviteState: "PENDING",
      createdBy: actorUserId,
    })
    .returning();

  const inviteStatus = await sendUserInviteEmail({
    userId: created.id,
    name: created.name,
    email: created.email,
    authUserId: created.authUserId,
    tenantName: "Hệ thống quản lý đăng ký và check-in sự kiện (Super Admin)",
    actorUserId,
  });

  await logAudit({
    tenantId: null,
    actorUserId,
    action: "super_admin.create",
    entityType: "user",
    entityId: created.id,
    detail: { email: created.email, inviteSent: inviteStatus.sent },
    ip,
  });

  return { admin: created, inviteStatus };
}

export async function updateSuperAdmin(
  actorUserId: string,
  targetUserId: string,
  input: {
    name?: string;
    isActive?: boolean;
    action?: "resend-invite" | "reset-password" | "unlock";
  },
  ip?: string | null
) {
  const [target] = await db
    .select()
    .from(schema.users)
    .where(and(eq(schema.users.id, targetUserId), eq(schema.users.role, "SUPER_ADMIN")))
    .limit(1);

  if (!target) {
    throw createSuperError("Không tìm thấy Super Admin.", 404, "USER_NOT_FOUND");
  }

  if (input.action === "resend-invite") {
    const inviteStatus = await sendUserInviteEmail({
      userId: target.id,
      name: target.name,
      email: target.email,
      authUserId: target.authUserId,
      tenantName: "Hệ thống quản lý đăng ký và check-in sự kiện (Super Admin)",
      actorUserId,
    });
    await logAudit({
      tenantId: null,
      actorUserId,
      action: "super_admin.invite.resend",
      entityType: "user",
      entityId: target.id,
      detail: { sent: inviteStatus.sent },
      ip,
    });
    return { ok: true, inviteStatus };
  }

  if (input.action === "reset-password") {
    if (target.inviteState !== "ACCEPTED") {
      throw createSuperError("Tài khoản chưa kích hoạt mật khẩu ban đầu.", 422, "INVITE_NOT_ACCEPTED");
    }
    await db
      .update(schema.users)
      .set({ mustChangePassword: true, updatedAt: new Date().toISOString() })
      .where(eq(schema.users.id, target.id));
    const resetStatus = await sendPasswordResetEmail({
      userId: target.id,
      name: target.name,
      email: target.email,
      actorUserId,
    });
    await logAudit({
      tenantId: null,
      actorUserId,
      action: "super_admin.password.reset",
      entityType: "user",
      entityId: target.id,
      detail: { sent: resetStatus.sent },
      ip,
    });
    return { ok: true, resetStatus };
  }

  if (input.action === "unlock") {
    await clearUserFailedLogins(target.id);
    await logAudit({
      tenantId: null,
      actorUserId,
      action: "super_admin.unlock",
      entityType: "user",
      entityId: target.id,
      ip,
    });
    return { ok: true };
  }

  // Last Super Admin protection (§10.6, §11, API #34) MUST precede self-lock check
  await assertNotLastActiveSuperAdmin(targetUserId, { isActive: input.isActive });

  if (actorUserId === targetUserId && input.isActive === false) {
    throw createSuperError("Không thể tự khoá tài khoản của chính mình.", 422, "CANNOT_LOCK_SELF");
  }

  if (input.isActive === true && target.inviteState !== "ACCEPTED") {
    throw createSuperError(
      "Tài khoản chưa kích hoạt mật khẩu từ lời mời.",
      422,
      "INVITE_NOT_ACCEPTED"
    );
  }

  const updates: Record<string, any> = { updatedAt: new Date().toISOString() };
  if (input.name !== undefined && input.name.trim()) updates.name = input.name.trim();
  if (input.isActive !== undefined) updates.isActive = input.isActive;

  const [updated] = await db
    .update(schema.users)
    .set(updates)
    .where(eq(schema.users.id, targetUserId))
    .returning();

  if (input.isActive === false) {
    await revokeAllUserSessions(targetUserId, "SUPER_ADMIN_LOCKED");
  }

  await logAudit({
    tenantId: null,
    actorUserId,
    action: input.isActive === false ? "super_admin.lock" : "super_admin.update",
    entityType: "user",
    entityId: targetUserId,
    detail: { isActive: updated.isActive, name: updated.name },
    ip,
  });

  return { admin: updated };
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
        fromName: process.env.EMAIL_FALLBACK_FROM_NAME || "Hệ thống quản lý đăng ký và check-in sự kiện",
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

  const sysSettings = await getSystemSettings();
  const eventDef = sysSettings.operational?.eventDefaultEmail || null;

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
    eventDefault: {
      configured: Boolean(eventDef?.fromEmail || eventDef?.smtpHost || eventDef?.hasApiKey),
      providerType: eventDef?.providerType || "SMTP",
      fromName: eventDef?.fromName || "",
      fromEmail: eventDef?.fromEmail || "",
      replyTo: eventDef?.replyTo || "",
      smtpHost: eventDef?.smtpHost || "",
      smtpPort: eventDef?.smtpPort ?? 587,
      smtpUser: eventDef?.smtpUser || "",
      hasSmtpPass: Boolean(eventDef?.hasSmtpPass),
      hasApiKey: Boolean(eventDef?.hasApiKey),
    },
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
    eventDefault?: {
      providerType?: "SMTP" | "RESEND" | "SENDGRID" | "SES" | "BREVO";
      fromName?: string;
      fromEmail?: string;
      replyTo?: string | null;
      smtpHost?: string | null;
      smtpPort?: number | null;
      smtpUser?: string | null;
      smtpPass?: string;
      apiKey?: string;
    };
  },
  ip?: string | null
) {
  const current = await getSystemEmailSettingsView();
  const nextSysProvider = String(input.providerType || current.providerType || "SMTP").toUpperCase();
  if (input.smtpHost !== undefined && input.smtpHost !== null && input.smtpHost.trim()) {
    if (nextSysProvider === "SES") {
      validateSesEndpoint(input.smtpHost.trim());
    } else {
      normalizeAndValidateSmtpHostname(input.smtpHost.trim());
    }
  }
  if (input.smtpPort !== undefined && input.smtpPort !== null) {
    validateAllowedSmtpPort(input.smtpPort);
  }

  const updates: Record<string, any> = {
    updatedBy: actorUserId,
    updatedAt: new Date().toISOString(),
  };

  if (input.providerType !== undefined) updates.providerType = input.providerType;
  if (input.fromName !== undefined) updates.fromName = input.fromName.trim();
  if (input.fromEmail !== undefined) updates.fromEmail = input.fromEmail.trim();
  if (input.replyTo !== undefined) updates.replyTo = input.replyTo;
  if (input.smtpHost !== undefined) updates.smtpHost = input.smtpHost?.trim() || null;
  if (input.smtpPort !== undefined) updates.smtpPort = input.smtpPort;
  if (input.smtpUser !== undefined) updates.smtpUser = input.smtpUser?.trim() || null;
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

  if (input.eventDefault && typeof input.eventDefault === "object") {
    const evIn = input.eventDefault;
    const prevRawEv = (await getInternalEventDefaultEmailConfig()) || {};
    const nextEvProvider = String(evIn.providerType || prevRawEv.providerType || "SMTP").toUpperCase();
    if (evIn.smtpHost !== undefined && evIn.smtpHost !== null && evIn.smtpHost.trim()) {
      if (nextEvProvider === "SES") {
        validateSesEndpoint(evIn.smtpHost.trim());
      } else {
        normalizeAndValidateSmtpHostname(evIn.smtpHost.trim());
      }
    }
    if (evIn.smtpPort !== undefined && evIn.smtpPort !== null) {
      validateAllowedSmtpPort(evIn.smtpPort);
    }

    const nextEventDefault = {
      ...prevRawEv,
      providerType: (evIn.providerType || prevRawEv.providerType || "SMTP") as any,
      fromName: evIn.fromName !== undefined ? evIn.fromName.trim() : prevRawEv.fromName || null,
      fromEmail: evIn.fromEmail !== undefined ? evIn.fromEmail.trim().toLowerCase() : prevRawEv.fromEmail || null,
      replyTo: evIn.replyTo !== undefined ? evIn.replyTo?.trim() || null : prevRawEv.replyTo || null,
      smtpHost: evIn.smtpHost !== undefined ? evIn.smtpHost?.trim() || null : prevRawEv.smtpHost || null,
      smtpPort: evIn.smtpPort !== undefined ? evIn.smtpPort : prevRawEv.smtpPort ?? 587,
      smtpUser: evIn.smtpUser !== undefined ? evIn.smtpUser?.trim() || null : prevRawEv.smtpUser || null,
      smtpPassEncrypted:
        evIn.smtpPass && evIn.smtpPass.trim()
          ? encryptSecret(evIn.smtpPass.trim())
          : prevRawEv.smtpPassEncrypted || null,
      apiKeyEncrypted:
        evIn.apiKey && evIn.apiKey.trim()
          ? encryptSecret(evIn.apiKey.trim())
          : prevRawEv.apiKeyEncrypted || null,
    };

    await updateSystemSettings(
      actorUserId,
      { operational: { eventDefaultEmail: nextEventDefault } },
      ip
    );
  }

  await logAudit({
    tenantId: null,
    actorUserId,
    action: "system_email_settings.update",
    entityType: "email_settings",
    entityId: current.id,
    detail: {
      providerType: updates.providerType || current.providerType,
      fromEmail: updates.fromEmail || current.fromEmail,
      eventDefaultUpdated: Boolean(input.eventDefault),
    },
    ip,
  });

  return await getSystemEmailSettingsView();
}

export async function exportTenantsExcelBuffer(query: ListTenantsQuery = {}): Promise<Buffer> {
  const result = await listTenantsWithStats({ ...query, page: 1, pageSize: 5000 });
  const rows = result.items.map((t) => ({
    "Tên tổ chức": t.name,
    Slug: t.slug,
    "Trạng thái": t.status === "ACTIVE" ? "Hoạt động" : "Tạm khoá",
    "Gói dịch vụ": t.planKey || t.plan,
    "Hết hạn gói": t.planExpiresAt || "Không giới hạn",
    "Người liên hệ": t.contactName || "",
    "SĐT liên hệ": t.contactPhone || "",
    "Email liên hệ": t.contactEmail || "",
    "Sự kiện OPEN": t.stats.openEvents,
    "Tổng sự kiện": t.stats.eventsTotal,
    "Tài khoản nội bộ": `${t.stats.usersActive}/${t.stats.usersTotal}`,
    "Đăng ký tháng này": t.stats.registrationsThisMonth,
    "Tổng đăng ký": t.stats.registrationsTotal,
    "Domain riêng": t.stats.customDomainsCount,
    "Ngày tạo": t.createdAt,
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Tenants");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export { getDefaultLimitsForPlan };
