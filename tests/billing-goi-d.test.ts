import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockState = vi.hoisted(() => {
  return {
    actor: {
      userId: "sa-1",
      tenantId: "t-self-1",
      role: "SUPER_ADMIN",
    },
    sentEmails: [] as Array<{ to: string; subject: string; html: string; text: string }>,
    ga4Events: [] as Array<Record<string, any>>,
    uploadedEvidence: [] as Array<{ path: string; bytes: number; mime: string }>,
    sysSettingsState: {
      trialDays: 14,
      refundApprovalThreshold: 750000,
      poweredByText: "Check-in bởi Picity",
      dataPushEnabled: true,
      disposableEmailDomains: ["custom-spam.org"],
      tierLimits: {} as Record<string, any>,
      sellerInfo: {
        legalName: "Công ty Cổ phần Picity",
        taxCode: "0312345678",
        address: "TP. Hồ Chí Minh",
        contactEmail: "billing@picity.vn",
        contactPhone: "19000000",
        disclaimer: "Biên nhận xác nhận thanh toán dịch vụ — không phải hoá đơn VAT.",
      },
      cronHealth: {
        lastStatus: "OK",
        lastRunAt: "2026-11-18T01:00:00.000Z",
      } as Record<string, any>,
    },
    planPrices: [
      { id: "pp-1", plan: "STANDARD", cycle: "MONTHLY", priceVnd: 49000, isActive: true, updatedAt: "2026-11-18T00:00:00.000Z" },
      { id: "pp-2", plan: "STANDARD", cycle: "YEARLY", priceVnd: 490000, isActive: true, updatedAt: "2026-11-18T00:00:00.000Z" },
      { id: "pp-3", plan: "PREMIUM", cycle: "MONTHLY", priceVnd: 99000, isActive: true, updatedAt: "2026-11-18T00:00:00.000Z" },
      { id: "pp-4", plan: "PREMIUM", cycle: "YEARLY", priceVnd: 990000, isActive: true, updatedAt: "2026-11-18T00:00:00.000Z" },
    ] as Array<Record<string, any>>,
    eventTierPrices: [
      {
        id: "etp-1",
        tier: "SINGLE",
        displayName: "Lẻ 1 sự kiện",
        priceVnd: 29000,
        guestCap: 100,
        isActive: true,
        updatedAt: "2026-11-18T00:00:00.000Z",
      },
    ] as Array<Record<string, any>>,
    planCatalog: [] as Array<Record<string, any>>,
    platformSettings: [
      {
        id: "ps-1",
        key: "default",
        cronHealth: { lastStatus: "OK", lastRunAt: "2026-11-18T01:00:00.000Z" },
        updatedAt: "2026-11-18T00:00:00.000Z",
      },
    ] as Array<Record<string, any>>,
    tenants: [] as Array<Record<string, any>>,
    users: [] as Array<Record<string, any>>,
    events: [] as Array<Record<string, any>>,
    registrations: [] as Array<Record<string, any>>,
    eventDomains: [] as Array<Record<string, any>>,
    eventIntegrations: [] as Array<Record<string, any>>,
    trialSignups: [] as Array<Record<string, any>>,
    promoCodes: [] as Array<Record<string, any>>,
    orderCounters: [] as Array<Record<string, any>>,
    orders: [] as Array<Record<string, any>>,
    payments: [] as Array<Record<string, any>>,
    paymentWebhookEvents: [] as Array<Record<string, any>>,
    promoRedemptions: [] as Array<Record<string, any>>,
    subscriptions: [] as Array<Record<string, any>>,
    unmatchedPayments: [] as Array<Record<string, any>>,
    systemEmailLogs: [] as Array<Record<string, any>>,
    tenantFeatureGrants: [] as Array<Record<string, any>>,
    refunds: [] as Array<Record<string, any>>,
    eventRejectionCounts: [] as Array<Record<string, any>>,
    trialAbuseRecords: [] as Array<Record<string, any>>,
    jobs: [] as Array<Record<string, any>>,
    audits: [] as Array<Record<string, any>>,
    txQueue: Promise.resolve() as Promise<unknown>,
  };
});

vi.mock("@/lib/auth/context", () => ({
  getAdminContext: vi.fn(async () => ({
    userId: mockState.actor.userId,
    tenantId: mockState.actor.tenantId,
    role: "ADMIN",
  })),
  getSuperAdminContext: vi.fn(async () => ({
    userId: mockState.actor.userId,
    tenantId: null,
    role: "SUPER_ADMIN",
  })),
  requireRole: vi.fn(() => {}),
  requireEventAccess: vi.fn(async () => {}),
}));

vi.mock("@/lib/super/system-settings", () => ({
  isSystemLockdownEnabled: vi.fn(async () => false),
  isSystemDataPushEnabled: vi.fn(async () => mockState.sysSettingsState.dataPushEnabled),
  getSystemSettings: vi.fn(async () => ({
    saas: {
      allowNewTenantCustomDomains: true,
      defaultMaxCustomDomainsPerEvent: 1,
      defaultPlan: "STANDARD",
      wildcardSubdomainConfigured: false,
      saasEnabled: true,
      rootDomain: "checkin.picity.vn",
      rootDomainOwned: true,
      subdomainActive: false,
      appBaseUrl: "https://checkin.picity.vn",
      domainCnameTarget: "cname.vercel-dns.com",
    },
    security: {
      inviteExpiryHours: 48,
      resetPasswordExpiryHours: 1,
      maxFailedLogins: 5,
      lockoutMinutes: 15,
      sessionHours: 12,
      passwordRemindDays: 180,
    },
    operational: {
      defaultLcdWelcomeSeconds: 10,
      defaultTicketExpiresHoursAfterEnd: 12,
      maintenanceMode: false,
      maintenanceMessage: null,
      dataPushEnabled: mockState.sysSettingsState.dataPushEnabled,
      lockdownEnabled: false,
      lockdownReason: null,
      lockdownUpdatedAt: null,
      lockdownUpdatedBy: null,
      trialDays: mockState.sysSettingsState.trialDays,
      planPrices: {},
      eventTierPrices: [],
      tierLimits: mockState.sysSettingsState.tierLimits,
      refundApprovalThreshold: mockState.sysSettingsState.refundApprovalThreshold,
      sellerInfo: mockState.sysSettingsState.sellerInfo,
      disposableEmailDomains: mockState.sysSettingsState.disposableEmailDomains,
    },
    systemEmailTemplates: {},
    systemBranding: {
      primaryColor: "#0A2969",
      secondaryColor: "#00D2D3",
      fontKey: "be-vietnam-pro",
      logoUrl: null,
      poweredByText: mockState.sysSettingsState.poweredByText,
    },
    cronHealth: mockState.sysSettingsState.cronHealth,
  })),
  updateSystemSettings: vi.fn(async (_actorId: string, patch: any) => {
    if (patch?.operational) {
      if (patch.operational.trialDays !== undefined) {
        mockState.sysSettingsState.trialDays = Number(patch.operational.trialDays);
      }
      if (patch.operational.refundApprovalThreshold !== undefined) {
        mockState.sysSettingsState.refundApprovalThreshold = Number(
          patch.operational.refundApprovalThreshold
        );
      }
      if (patch.operational.tierLimits !== undefined) {
        mockState.sysSettingsState.tierLimits = patch.operational.tierLimits;
      }
      if (patch.operational.sellerInfo !== undefined) {
        mockState.sysSettingsState.sellerInfo = patch.operational.sellerInfo;
      }
      if (patch.operational.disposableEmailDomains !== undefined) {
        mockState.sysSettingsState.disposableEmailDomains = patch.operational.disposableEmailDomains;
      }
      if (patch.operational.dataPushEnabled !== undefined) {
        mockState.sysSettingsState.dataPushEnabled = Boolean(patch.operational.dataPushEnabled);
      }
    }
    if (patch?.systemBranding?.poweredByText !== undefined) {
      mockState.sysSettingsState.poweredByText = patch.systemBranding.poweredByText;
    }
  }),
}));

vi.mock("@/lib/audit/log", () => ({
  logAudit: vi.fn(async (entry: any) => {
    mockState.audits.push(entry);
  }),
}));

vi.mock("@/lib/email/service", () => {
  const sysCreds = {
    providerType: "MOCK",
    fromName: "Picity Check-in",
    fromEmail: "noreply@picity.vn",
    replyTo: "support@picity.vn",
    fromDomain: "picity.vn",
    level: "LEVEL_1",
  };
  return {
    resolveEmailSettings: vi.fn(async () => sysCreds),
    resolveEmailRoute: vi.fn(async (kind: any) => ({
      route: "SYSTEM",
      kind,
      identity: "SYSTEM_CRITICAL",
      credentials: sysCreds,
      from: { name: sysCreds.fromName, email: sysCreds.fromEmail, replyTo: sysCreds.replyTo },
      fallbackReason: null,
      fallbackToSystem: true,
      customEmailStatus: "OFF",
      misconfiguredError: null,
    })),
    sendEmailWithProvider: vi.fn(async (opts: any) => {
      mockState.sentEmails.push({
        to: opts.to,
        subject: opts.subject,
        html: opts.html,
        text: opts.text,
      });
      return {
        success: true,
        messageId: `msg-${mockState.sentEmails.length}`,
        provider: "MOCK",
        fromDomain: "picity.vn",
      };
    }),
  };
});

vi.mock("@/lib/jobs/queue", () => ({
  enqueueJob: vi.fn(async (params: any) => {
    if (params.dedupeKey) {
      const dup = mockState.jobs.find((j) => j.dedupeKey === params.dedupeKey);
      if (dup) return { jobId: dup.id, isDuplicate: true };
    }
    const row = {
      id: crypto.randomUUID(),
      tenantId: params.tenantId,
      type: params.type,
      payload: params.payload,
      status: "QUEUED",
      attempts: 0,
      lastError: null,
      dedupeKey: params.dedupeKey || null,
      createdAt: "2026-11-18T10:00:00.000Z",
      updatedAt: "2026-11-18T10:00:00.000Z",
    };
    mockState.jobs.push(row);
    return { jobId: row.id, isDuplicate: false };
  }),
}));

vi.mock("@/lib/storage", () => ({
  validateRefundEvidenceBuffer: vi.fn((buffer: Buffer) => {
    if (!buffer || buffer.length === 0) {
      return { valid: false, mimeType: null, extension: null, error: "Tệp rỗng." };
    }
    if (buffer.length > 10 * 1024 * 1024) {
      return { valid: false, mimeType: null, extension: null, error: "Tệp vượt quá 10 MB." };
    }
    // Check magic bytes PDF or PNG or JPEG
    const isPdf = buffer.slice(0, 4).toString("utf8") === "%PDF";
    const isPng = buffer[0] === 0x89 && buffer[1] === 0x50;
    const isJpg = buffer[0] === 0xff && buffer[1] === 0xd8;
    if (!isPdf && !isPng && !isJpg) {
      return {
        valid: false,
        mimeType: null,
        extension: null,
        error: "Chỉ chấp nhận ảnh JPG/PNG hoặc file PDF hợp lệ.",
      };
    }
    return {
      valid: true,
      mimeType: isPdf ? "application/pdf" : isPng ? "image/png" : "image/jpeg",
      extension: isPdf ? "pdf" : isPng ? "png" : "jpg",
    };
  }),
  uploadRefundEvidence: vi.fn(async (buf: Buffer, params: any) => {
    const p = `refunds/${params.refundId}/${crypto.randomUUID()}.${params.extension}`;
    mockState.uploadedEvidence.push({ path: p, bytes: buf.length, mime: params.mimeType });
    return p;
  }),
  getSignedRefundEvidenceUrl: vi.fn(async (storagePath: string | null) =>
    storagePath ? `https://signed.mock/${storagePath}?exp=300` : null
  ),
}));

vi.mock("@/lib/db", async () => {
  const schema = await import("@/db/schema");

  const tableArrays = () => [
    ["planPrices", schema.planPrices],
    ["eventTierPrices", schema.eventTierPrices],
    ["planCatalog", schema.planCatalog],
    ["platformSettings", schema.platformSettings],
    ["tenants", schema.tenants],
    ["users", schema.users],
    ["events", schema.events],
    ["registrations", schema.registrations],
    ["eventDomains", schema.eventDomains],
    ["eventIntegrations", schema.eventIntegrations],
    ["trialSignups", schema.trialSignups],
    ["promoCodes", schema.promoCodes],
    ["orderCounters", schema.orderCounters],
    ["orders", schema.orders],
    ["payments", schema.payments],
    ["paymentWebhookEvents", schema.paymentWebhookEvents],
    ["promoRedemptions", schema.promoRedemptions],
    ["subscriptions", schema.subscriptions],
    ["unmatchedPayments", schema.unmatchedPayments],
    ["systemEmailLogs", schema.systemEmailLogs],
    ["tenantFeatureGrants", schema.tenantFeatureGrants],
    ["refunds", schema.refunds],
    ["eventRejectionCounts", schema.eventRejectionCounts],
    ["trialAbuseRecords", schema.trialAbuseRecords],
    ["jobs", schema.jobs],
  ] as const;

  const getRows = (table: any): Array<Record<string, any>> => {
    for (const [key, tbl] of tableArrays()) {
      if (table === tbl) return (mockState as any)[key];
    }
    return [];
  };

  function resolveValueChunk(c: any) {
    if (c && typeof c === "object" && "value" in c && !Array.isArray(c.value)) {
      return c.value;
    }
    return c;
  }

  function matchCondition(cond: any, row: Record<string, any>): boolean {
    if (!cond) return true;
    const chunks: any[] = Array.isArray(cond.queryChunks) ? cond.queryChunks : [];
    if (chunks.length === 0) return true;

    const stringText = chunks
      .filter((c) => c && Array.isArray(c.value))
      .map((c) => String(c.value[0] || ""))
      .join(" ");

    const hasChildSql = chunks.some((c) => c && Array.isArray(c?.queryChunks));
    if (hasChildSql) {
      const isNotWrapper = stringText.trim().toLowerCase().startsWith("not");
      const children = chunks.filter((c) => c && Array.isArray(c?.queryChunks));
      if (isNotWrapper && children.length === 1) {
        return !matchCondition(children[0], row);
      }
      const isOr = chunks.some(
        (c) => Array.isArray(c?.value) && String(c.value[0]).toLowerCase().includes(" or ")
      );
      if (isOr) return children.some((c) => matchCondition(c, row));
      return children.every((c) => matchCondition(c, row));
    }

    const colChunk = chunks.find((c) => c && typeof c === "object" && typeof c.name === "string");
    if (!colChunk) return true;
    const colName = colChunk.name;
    const rowVal = row[colName];

    if (/\bis\s+null\b/i.test(stringText)) return rowVal === null || rowVal === undefined;
    if (/\bis\s+not\s+null\b/i.test(stringText)) return rowVal !== null && rowVal !== undefined;

    const rawVals = chunks
      .filter((c) => c !== colChunk && !Array.isArray(c?.value))
      .map(resolveValueChunk);

    if (/\bnot\s+in\b/i.test(stringText)) {
      const flat = rawVals.flatMap((v) => (Array.isArray(v) ? v.map(resolveValueChunk) : [v]));
      return !flat.includes(rowVal);
    }
    if (/\bin\b/i.test(stringText)) {
      const flat = rawVals.flatMap((v) => (Array.isArray(v) ? v.map(resolveValueChunk) : [v]));
      return flat.includes(rowVal);
    }

    const target = rawVals[rawVals.length - 1];
    if (stringText.includes("<>") || stringText.includes("!=")) return rowVal !== target;
    if (stringText.includes(">=")) return rowVal != null && String(rowVal) >= String(target ?? "");
    if (stringText.includes("<=")) return rowVal != null && String(rowVal) <= String(target ?? "");
    if (stringText.includes(">")) return rowVal != null && String(rowVal) > String(target ?? "");
    if (stringText.includes("<")) return rowVal != null && String(rowVal) < String(target ?? "");
    if (stringText.includes("=")) return rowVal === target;
    return true;
  }

  function applyFieldProjection(
    row: Record<string, any>,
    selection?: Record<string, any>,
    allMatched?: Array<Record<string, any>>
  ): Record<string, any> {
    if (!selection) return { ...row };
    const out: Record<string, any> = {};
    for (const [alias, col] of Object.entries(selection)) {
      if (col && Array.isArray(col.queryChunks)) {
        const chunkText = col.queryChunks
          .map((x: any) => (Array.isArray(x?.value) ? x.value.join("") : ""))
          .join("");
        if (/count\(/i.test(chunkText)) {
          out[alias] = allMatched ? allMatched.length : 1;
          continue;
        }
      }
      const colName = col?.name || alias;
      out[alias] = row[colName];
    }
    return out;
  }

  function makeExecutor() {
    const exec: any = {
      select(selection?: Record<string, any>) {
        let table: any = null;
        let whereCond: any = null;
        let limitCount: number | null = null;
        const qb: any = {
          from(t: any) {
            table = t;
            return qb;
          },
          where(cond: any) {
            whereCond = cond;
            return qb;
          },
          orderBy() {
            return qb;
          },
          for() {
            return qb;
          },
          limit(n: number) {
            limitCount = n;
            return qb;
          },
          then(resolve: (val: any) => void, reject?: (err: any) => void) {
            return Promise.resolve().then(() => {
              const allRows = getRows(table);
              let matched = whereCond ? allRows.filter((r) => matchCondition(whereCond, r)) : [...allRows];
              if (limitCount !== null) matched = matched.slice(0, limitCount);
              const isAggOnly =
                selection &&
                Object.values(selection).every((v: any) => v && Array.isArray(v.queryChunks));
              const out = isAggOnly
                ? [applyFieldProjection({}, selection, matched)]
                : matched.map((r) => applyFieldProjection(r, selection, matched));
              return resolve ? resolve(out) : out;
            }, reject);
          },
        };
        return qb;
      },

      insert(table: any) {
        let payloads: Array<Record<string, any>> = [];
        let conflictMode: "error" | "nothing" | "update" = "error";
        let conflictSet: Record<string, any> | null = null;
        let doReturning = false;

        const qb: any = {
          values(v: any) {
            payloads = Array.isArray(v) ? v : [v];
            return qb;
          },
          onConflictDoNothing() {
            conflictMode = "nothing";
            return qb;
          },
          onConflictDoUpdate(opts: any) {
            conflictMode = "update";
            conflictSet = opts?.set || null;
            return qb;
          },
          returning() {
            doReturning = true;
            return qb;
          },
          then(resolve: (val: any) => void, reject?: (err: any) => void) {
            try {
              const rows = getRows(table);
              const inserted: Array<Record<string, any>> = [];
              for (const raw of payloads) {
                const hasPkEventId = table === schema.eventRejectionCounts;
                const row: Record<string, any> = {
                  ...(table !== schema.orderCounters && !hasPkEventId && !raw.id
                    ? { id: crypto.randomUUID() }
                    : {}),
                  ...raw,
                };
                if (table === schema.eventRejectionCounts) {
                  const existing = rows.find((r) => r.eventId === row.eventId);
                  if (existing && conflictMode === "update") {
                    existing.rejectedCount = (existing.rejectedCount || 0) + 1;
                    existing.lastRejectedAt = row.lastRejectedAt;
                    inserted.push({ ...existing });
                    continue;
                  }
                }
                if (table === schema.systemEmailLogs) {
                  const existing = rows.find((r) => r.idempotencyKey === row.idempotencyKey);
                  if (existing && conflictMode === "update" && conflictSet) {
                    Object.assign(existing, conflictSet);
                    inserted.push({ ...existing });
                    continue;
                  }
                }
                if (table === schema.subscriptions && row.status === undefined) {
                  row.status = "ACTIVE";
                }
                rows.push(row);
                inserted.push({ ...row });
              }
              resolve(doReturning ? inserted : undefined);
            } catch (err) {
              if (reject) reject(err);
              else throw err;
            }
          },
        };
        return qb;
      },

      update(table: any) {
        let patch: Record<string, any> = {};
        let whereCond: any = null;
        let doReturning = false;
        const qb: any = {
          set(v: Record<string, any>) {
            patch = v;
            return qb;
          },
          where(cond: any) {
            whereCond = cond;
            return qb;
          },
          returning() {
            doReturning = true;
            return qb;
          },
          then(resolve: (val: any) => void, reject?: (err: any) => void) {
            try {
              const rows = getRows(table);
              const updated: Array<Record<string, any>> = [];
              for (const r of rows) {
                if (!whereCond || matchCondition(whereCond, r)) {
                  Object.assign(r, patch);
                  updated.push({ ...r });
                }
              }
              resolve(doReturning ? updated : undefined);
            } catch (err) {
              if (reject) reject(err);
              else throw err;
            }
          },
        };
        return qb;
      },

      async transaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
        const run = mockState.txQueue.then(async () => await fn(exec));
        mockState.txQueue = run.catch(() => {});
        return run;
      },
    };
    return exec;
  }

  return { db: makeExecutor() };
});

import { resetBillingClock, setBillingClock } from "@/lib/billing/clock";
import { can } from "@/lib/billing/can";
import { formatPoweredByLabel, resolvePoweredByBrandingSync } from "@/lib/billing/branding";
import { getEventRejectionCount, incrementEventRejectionCount } from "@/lib/billing/rejection-counts";
import {
  assessTrialSignupRisk,
  hashNormalizedIdentifier,
  normalizeCanonicalTrialEmail,
  recordTrialAbuseForDeletedTenant,
} from "@/lib/billing/trial-abuse";
import { setTrackingFetchForTests, trackServerEvent } from "@/lib/billing/tracking";
import { checkOpenEventsLimit, checkUserLimit } from "@/lib/saas/limits";
import { runBillingMaintenanceCron, runBillingRemindersCron } from "@/lib/billing/crons";
import {
  GET as getSubscriptionRoute,
} from "@/app/api/billing/subscription/route";
import {
  GET as getReceiptRoute,
} from "@/app/api/billing/receipts/[orderId]/route";
import {
  POST as cronMaintenancePost,
} from "@/app/api/cron/billing-maintenance/route";
import {
  POST as cronRemindersPost,
} from "@/app/api/cron/billing-reminders/route";
import {
  GET as superOrdersGet,
} from "@/app/api/super/billing/orders/route";
import {
  POST as superConfirmManualPost,
} from "@/app/api/super/billing/orders/[id]/confirm-manual/route";
import {
  POST as superCancelOrderPost,
} from "@/app/api/super/billing/orders/[id]/cancel/route";
import {
  POST as superResolveUnmatchedPost,
} from "@/app/api/super/billing/unmatched/[id]/resolve/route";
import {
  GET as superPromosGet,
  POST as superPromosPost,
} from "@/app/api/super/billing/promo-codes/route";
import {
  PATCH as superPromoPatch,
} from "@/app/api/super/billing/promo-codes/[id]/route";
import {
  GET as superRefundsGet,
  POST as superRefundsPost,
} from "@/app/api/super/billing/refunds/route";
import {
  POST as superRefundDecisionPost,
} from "@/app/api/super/billing/refunds/[id]/decision/route";
import {
  POST as superRefundCompletePost,
} from "@/app/api/super/billing/refunds/[id]/complete/route";
import {
  GET as superSettingsGet,
  PATCH as superSettingsPatch,
} from "@/app/api/super/billing/settings/route";
import {
  DELETE as superGrantsDelete,
  GET as superGrantsGet,
  POST as superGrantsPost,
} from "@/app/api/super/billing/grants/route";

function seedSelfServeTenant(overrides: Record<string, any> = {}) {
  const row = {
    id: "t-self-1",
    name: "Công ty Khách Thử",
    slug: "cong-ty-khach-thu",
    status: "ACTIVE",
    plan: "STANDARD",
    planKey: "STANDARD",
    registrationSource: "TRIAL",
    planStartedAt: "2026-11-10T00:00:00.000Z",
    planExpiresAt: "2026-11-24T00:00:00.000Z",
    contactEmail: "admin@khach.vn",
    contactPhone: "0912345678",
    featureFlags: {},
    allowCustomDomains: true,
    maxCustomDomainsPerEvent: null,
    planLimits: null,
    ...overrides,
  };
  mockState.tenants.push(row);
  return row;
}

describe("Phase 2 Batch 2 — Gói d (Quản lý + Super Admin Nhóm 11 + Cron + Chiêu bán)", () => {
  beforeEach(() => {
    process.env.BILLING_ENABLED = "true";
    process.env.CRON_SECRET = "test-cron-secret";
    setBillingClock(() => new Date("2026-11-18T10:00:00.000Z"));
    mockState.actor = { userId: "sa-1", tenantId: "t-self-1", role: "SUPER_ADMIN" };
    mockState.sentEmails = [];
    mockState.ga4Events = [];
    mockState.uploadedEvidence = [];
    mockState.sysSettingsState.trialDays = 14;
    mockState.sysSettingsState.refundApprovalThreshold = 750000;
    mockState.sysSettingsState.poweredByText = "Check-in bởi Picity";
    mockState.sysSettingsState.dataPushEnabled = true;
    mockState.sysSettingsState.disposableEmailDomains = ["custom-spam.org"];
    mockState.platformSettings = [
      {
        id: "ps-1",
        key: "default",
        cronHealth: { lastStatus: "OK", lastRunAt: "2026-11-18T01:00:00.000Z" },
        updatedAt: "2026-11-18T00:00:00.000Z",
      },
    ];
    mockState.tenants = [];
    mockState.users = [];
    mockState.events = [];
    mockState.registrations = [];
    mockState.eventDomains = [];
    mockState.eventIntegrations = [];
    mockState.trialSignups = [];
    mockState.promoCodes = [];
    mockState.orderCounters = [];
    mockState.orders = [];
    mockState.payments = [];
    mockState.paymentWebhookEvents = [];
    mockState.promoRedemptions = [];
    mockState.subscriptions = [];
    mockState.unmatchedPayments = [];
    mockState.systemEmailLogs = [];
    mockState.tenantFeatureGrants = [];
    mockState.refunds = [];
    mockState.eventRejectionCounts = [];
    mockState.trialAbuseRecords = [];
    mockState.jobs = [];
    mockState.audits = [];
  });

  afterEach(() => {
    resetBillingClock();
    setTrackingFetchForTests(null);
  });

  it("P2-11: can() enforces feature gates by plan/grant & leaves core check-in/view/export/lcd open", () => {
    const stdTenant = {
      id: "t1",
      plan: "STANDARD",
      registrationSource: "TRIAL",
      hasPaidSubscription: true,
      planExpiresAt: "2026-12-01T00:00:00.000Z",
    };

    const webhookBlocked = can(stdTenant, null, "use_data_push", { intent: "configure" });
    expect(webhookBlocked.allowed).toBe(false);
    expect(webhookBlocked.statusCode).toBe(403);
    expect(webhookBlocked.code).toBe("PLAN_FEATURE_LOCKED");

    const embedBlocked = can(stdTenant, null, "use_embed", { intent: "configure" });
    expect(embedBlocked.allowed).toBe(false);
    expect(embedBlocked.code).toBe("PLAN_FEATURE_LOCKED");

    // Manual grant overrides plan restriction (§3.5)
    const grantedWebhook = can(stdTenant, null, "use_data_push", {
      activeGrants: ["WEBHOOK"],
      intent: "configure",
    });
    expect(grantedWebhook.allowed).toBe(true);

    // Core actions always open even when FREE / expired
    const freeTenant = {
      id: "t1",
      plan: "STANDARD",
      registrationSource: "TRIAL",
      hasPaidSubscription: false,
      planExpiresAt: "2026-11-01T00:00:00.000Z",
    };
    for (const action of ["checkin", "lcd", "view", "export", "create_order"] as const) {
      expect(can(freeTenant, null, action).allowed).toBe(true);
    }
  });

  it("P2-12 & P2-45: B2-07 GET /api/billing/subscription returns buyer-safe labels, limits, branding & 60d monthly upgrade suggestion", async () => {
    const t = seedSelfServeTenant({
      planExpiresAt: "2026-11-10T00:00:00.000Z", // Expired TRIAL -> FREE
    });
    mockState.users.push(
      { id: "u1", tenantId: t.id, role: "ADMIN", isActive: true, inviteState: "ACCEPTED" },
      { id: "u2", tenantId: t.id, role: "VIEWER", isActive: false, inviteState: "PENDING", inviteExpiresAt: "2026-11-25T00:00:00.000Z" }
    );
    mockState.events.push({ id: "ev-1", tenantId: t.id, name: "Sự kiện 1", status: "OPEN" });
    mockState.events.push({ id: "ev-2", tenantId: t.id, name: "Sự kiện 2", status: "OPEN" });
    mockState.orders.push(
      {
        id: "ord-ev-1",
        tenantId: t.id,
        kind: "EVENT",
        eventId: "ev-1",
        orderDisplayCode: "PICITY-20261112-0001",
        plan: null,
        cycle: null,
        originalAmountVnd: 29000,
        discountAmountVnd: 0,
        upgradeCreditVnd: 0,
        amountVnd: 29000,
        paidAmount: 29000,
        status: "PAID",
        validUntil: "2026-11-28T16:59:59.000Z",
        paidAt: "2026-11-12T08:00:00.000Z",
        expiredAt: "2026-11-12T08:15:00.000Z",
        createdAt: "2026-11-12T08:00:00.000Z",
      },
      {
        id: "ord-ev-2",
        tenantId: t.id,
        kind: "EVENT",
        eventId: "ev-2",
        orderDisplayCode: "PICITY-20261116-0002",
        plan: null,
        cycle: null,
        originalAmountVnd: 29000,
        discountAmountVnd: 0,
        upgradeCreditVnd: 0,
        amountVnd: 29000,
        paidAmount: 29000,
        status: "PAID",
        validUntil: "2026-11-29T16:59:59.000Z",
        paidAt: "2026-11-16T08:00:00.000Z",
        expiredAt: "2026-11-16T08:15:00.000Z",
        createdAt: "2026-11-16T08:00:00.000Z",
      }
    );

    const res = await getSubscriptionRoute(new NextRequest("http://localhost/api/billing/subscription"));
    expect(res.status).toBe(200);
    const json = await res.json();
    const serialized = JSON.stringify(json);

    expect(json.billingStatus).toBe("FREE");
    expect(json.planDisplayName).toBe("Miễn phí");
    expect(json.usage.pendingInvites).toBe(1);
    expect(json.poweredBy.visible).toBe(true);
    expect(json.poweredBy.removalBenefitLabel).toContain("Check-in bởi hệ thống");
    expect(json.upgradeSuggestion.show).toBe(true);
    expect(json.upgradeSuggestion.reason).toBe("MULTIPLE_EVENT_ORDERS");
    expect(json.orders[0].receiptUrl).toMatch(/^\/api\/billing\/receipts\//);
    expect(serialized).not.toMatch(/STANDARD|PREMIUM|CUSTOM|INTERNAL|LOCKED|Zalo/);
    expect(serialized).not.toMatch(/cancel|downgrade/i);
  });

  it("P2-13: B2-10 GET /api/billing/receipts/[orderId] serves real Vietnamese PDF only for PAID/PAID_MANUAL orders", async () => {
    const t = seedSelfServeTenant();
    mockState.orders.push(
      {
        id: "ord-paid",
        tenantId: t.id,
        kind: "SUBSCRIPTION",
        plan: "PREMIUM",
        cycle: "MONTHLY",
        orderDisplayCode: "PICITY-20261118-0001",
        originalAmountVnd: 99000,
        discountAmountVnd: 0,
        upgradeCreditVnd: 0,
        amountVnd: 99000,
        paidAmount: 99000,
        status: "PAID_MANUAL",
        paidAt: "2026-11-18T09:00:00.000Z",
        createdAt: "2026-11-18T08:50:00.000Z",
      },
      {
        id: "ord-pending",
        tenantId: t.id,
        kind: "EVENT",
        orderDisplayCode: "PICITY-20261118-0002",
        originalAmountVnd: 29000,
        discountAmountVnd: 0,
        upgradeCreditVnd: 0,
        amountVnd: 29000,
        paidAmount: 0,
        status: "PENDING",
        createdAt: "2026-11-18T09:55:00.000Z",
      }
    );

    const failPending = await getReceiptRoute(new NextRequest("http://localhost/api/billing/receipts/ord-pending"), {
      params: Promise.resolve({ orderId: "ord-pending" }),
    });
    expect(failPending.status).toBe(422);

    const okPaid = await getReceiptRoute(new NextRequest("http://localhost/api/billing/receipts/ord-paid"), {
      params: Promise.resolve({ orderId: "ord-paid" }),
    });
    expect(okPaid.status).toBe(200);
    expect(okPaid.headers.get("content-type")).toBe("application/pdf");
    const pdfBuf = Buffer.from(await okPaid.arrayBuffer());
    expect(pdfBuf.slice(0, 5).toString("utf8")).toBe("%PDF-");
  });

  it("P2-14 & P2-16: B2-13 maintenance cron enforces auth, expires PENDING & holds PARTIALLY_PAID into unmatched_payments without altering tenants.plan", async () => {
    const unauth = await cronMaintenancePost(
      new NextRequest("http://localhost/api/cron/billing-maintenance", { method: "POST" })
    );
    expect(unauth.status).toBe(401);

    const t = seedSelfServeTenant();
    mockState.orders.push(
      {
        id: "ord-exp-pending",
        tenantId: t.id,
        kind: "SUBSCRIPTION",
        plan: "STANDARD",
        cycle: "MONTHLY",
        orderDisplayCode: "PICITY-20261118-0010",
        originalAmountVnd: 49000,
        discountAmountVnd: 0,
        upgradeCreditVnd: 0,
        amountVnd: 49000,
        paidAmount: 0,
        status: "PENDING",
        expiredAt: "2026-11-18T09:00:00.000Z",
        createdAt: "2026-11-18T08:45:00.000Z",
      },
      {
        id: "ord-exp-partial",
        tenantId: t.id,
        kind: "SUBSCRIPTION",
        plan: "PREMIUM",
        cycle: "MONTHLY",
        orderDisplayCode: "PICITY-20261118-0011",
        originalAmountVnd: 99000,
        discountAmountVnd: 0,
        upgradeCreditVnd: 0,
        amountVnd: 99000,
        paidAmount: 40000,
        status: "PARTIALLY_PAID",
        expiredAt: "2026-11-18T09:00:00.000Z",
        createdAt: "2026-11-18T08:45:00.000Z",
      }
    );
    mockState.trialSignups.push({
      id: "ts-stale",
      email: "stale@test.vn",
      status: "PENDING",
      tokenExpiresAt: "2026-11-18T08:00:00.000Z",
    });

    const okRes = await cronMaintenancePost(
      new NextRequest("http://localhost/api/cron/billing-maintenance", {
        method: "POST",
        headers: { authorization: "Bearer test-cron-secret" },
      })
    );
    expect(okRes.status).toBe(200);
    const data = await okRes.json();
    expect(data.expiredOrders).toBe(2);
    expect(data.heldPartialOrders).toBe(1);
    expect(data.expiredTrialSignups).toBe(1);
    expect(mockState.unmatchedPayments).toHaveLength(1);
    expect(mockState.unmatchedPayments[0].amountVnd).toBe(40000);
    expect(mockState.tenants[0].plan).toBe("STANDARD"); // Never auto-mutated on expiry
    expect(mockState.platformSettings[0].cronHealth.lastStatus).toBe("OK"); // Phase 1 health intact
    expect(mockState.platformSettings[0].cronHealth.billingMaintenance).toBeTruthy();
  });

  it("P2-15 & P2-49: B2-14 reminders adapt to dynamic trialDays, skip Phase 1 MANUAL tenants, dedupe, and send post-event report", async () => {
    mockState.sysSettingsState.trialDays = 21; // Changed dynamically by Super Admin (§7.2)

    // 1. SELF_SERVE trial tenant with 3 days remaining (inside 4-day window relative to dynamic trialDays)
    seedSelfServeTenant({
      id: "t-self-4d",
      planExpiresAt: "2026-11-21T10:00:00.000Z",
      registrationSource: "TRIAL",
      contactEmail: "trial4d@khach.vn",
    });
    // 2. Phase 1 MANUAL tenant expiring soon -> MUST BE IGNORED by SaaS billing reminders
    seedSelfServeTenant({
      id: "t-manual",
      name: "Khách Phase 1",
      registrationSource: "MANUAL",
      planExpiresAt: "2026-11-21T10:00:00.000Z",
      contactEmail: "phase1@khach.vn",
    });
    // 3. Recently finished event -> post-event short report (§5.6, P2-49)
    mockState.events.push({
      id: "ev-ended",
      tenantId: "t-self-4d",
      name: "Sự kiện vừa kết thúc",
      status: "CLOSED",
      endsAt: "2026-11-18T08:00:00.000Z",
    });
    mockState.registrations.push(
      { id: "r1", tenantId: "t-self-4d", eventId: "ev-ended", status: "CHECKED_IN" },
      { id: "r2", tenantId: "t-self-4d", eventId: "ev-ended", status: "REGISTERED" }
    );

    const run1 = await runBillingRemindersCron();
    expect(run1.trialDays).toBe(21);
    expect(run1.evaluatedTenants).toBe(1);
    expect(run1.sentCount).toBe(2); // TRIAL_REMINDER_4D + EVENT_SHORT_REPORT
    expect(mockState.sentEmails.some((m) => m.to === "phase1@khach.vn")).toBe(false);
    expect(mockState.sentEmails.some((m) => m.subject.includes("Tổng kết nhanh sự kiện"))).toBe(true);

    // Re-run immediately -> must dedupe cleanly (0 duplicate emails)
    const run2 = await runBillingRemindersCron();
    expect(run2.sentCount).toBe(0);
    expect(run2.dedupedCount).toBe(2);

    // Cron route auth guard
    const okRoute = await cronRemindersPost(
      new NextRequest("http://localhost/api/cron/billing-reminders?key=test-cron-secret", {
        method: "POST",
      })
    );
    expect(okRoute.status).toBe(200);
  });

  it("P2-25 & P2-33: checkUserLimit includes unexpired PENDING invites; checkOpenEventsLimit excludes active EVENT-covered events", async () => {
    const t = seedSelfServeTenant({
      planExpiresAt: "2026-11-25T10:00:00.000Z", // TRIAL maxUsers=3, maxOpenEvents=1
    });
    mockState.users.push(
      { id: "u1", tenantId: t.id, isActive: true, inviteState: "ACCEPTED" },
      { id: "u2", tenantId: t.id, isActive: false, inviteState: "PENDING", inviteExpiresAt: "2026-11-20T00:00:00.000Z" },
      { id: "u3", tenantId: t.id, isActive: false, inviteState: "PENDING", inviteExpiresAt: "2026-11-20T00:00:00.000Z" },
      { id: "u4-exp", tenantId: t.id, isActive: false, inviteState: "PENDING", inviteExpiresAt: "2026-11-17T00:00:00.000Z" }
    );
    const userLimit = await checkUserLimit(t.id);
    expect(userLimit.current).toBe(3); // u1 + 2 unexpired invites (u4-exp ignored)
    expect(userLimit.allowed).toBe(false);

    mockState.events.push({
      id: "ev-covered",
      tenantId: t.id,
      status: "OPEN",
      formConfig: {},
    });
    mockState.orders.push({
      id: "ord-cov",
      tenantId: t.id,
      kind: "EVENT",
      eventId: "ev-covered",
      status: "PAID",
      validUntil: "2026-12-01T00:00:00.000Z",
    });

    const openLimit = await checkOpenEventsLimit(t.id);
    expect(openLimit.current).toBe(0); // EVENT-covered open event doesn't consume subscription cap
    expect(openLimit.allowed).toBe(true);
  });

  it("P2-19, P2-35, P2-40: Super Admin orders list, confirm-manual, cancel PENDING, unmatched resolve (never delete), promo lock rule", async () => {
    const t = seedSelfServeTenant({ id: "t-ord" });
    mockState.orders.push(
      {
        id: "ord-pending-1",
        tenantId: t.id,
        kind: "SUBSCRIPTION",
        plan: "PREMIUM",
        cycle: "MONTHLY",
        orderDisplayCode: "PICITY-20261118-0101",
        payosOrderCode: 101,
        originalAmountVnd: 99000,
        discountAmountVnd: 0,
        upgradeCreditVnd: 0,
        amountVnd: 99000,
        paidAmount: 0,
        status: "PENDING",
        expiredAt: "2026-11-18T10:15:00.000Z",
        createdAt: "2026-11-16T08:00:00.000Z", // >24h stale
      },
      {
        id: "ord-pending-cancel",
        tenantId: t.id,
        kind: "SUBSCRIPTION",
        plan: "STANDARD",
        cycle: "MONTHLY",
        orderDisplayCode: "PICITY-20261118-0102",
        payosOrderCode: 102,
        originalAmountVnd: 49000,
        discountAmountVnd: 0,
        upgradeCreditVnd: 0,
        amountVnd: 49000,
        paidAmount: 0,
        status: "PENDING",
        expiredAt: "2026-11-18T10:15:00.000Z",
        createdAt: "2026-11-18T09:50:00.000Z",
      }
    );
    mockState.unmatchedPayments.push({
      id: "unm-1",
      amountVnd: 49000,
      bankRef: "BANK-LATE-01",
      receivedAt: "2026-11-18T09:30:00.000Z",
      status: "UNRESOLVED",
      tenantId: t.id,
      orderId: null,
      createdAt: "2026-11-18T09:30:00.000Z",
    });

    // B2-11 list
    const listRes = await superOrdersGet(new NextRequest("http://localhost/api/super/billing/orders"));
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.summary.stalePendingOrdersCount).toBe(1);
    expect(listJson.summary.unresolvedUnmatchedCount).toBe(1);

    // B2-12 confirm manual
    const confRes = await superConfirmManualPost(
      new NextRequest("http://localhost/api/super/billing/orders/ord-pending-1/confirm-manual", {
        method: "POST",
        body: JSON.stringify({ bankRef: "MB-MANUAL-99", note: "Khách CK trực tiếp" }),
      }),
      { params: Promise.resolve({ id: "ord-pending-1" }) }
    );
    expect(confRes.status).toBe(200);
    expect(mockState.orders.find((o) => o.id === "ord-pending-1")?.status).toBe("PAID_MANUAL");

    // Cancel PENDING order
    const cancelRes = await superCancelOrderPost(
      new NextRequest("http://localhost/api/super/billing/orders/ord-pending-cancel/cancel", {
        method: "POST",
        body: JSON.stringify({ reason: "Khách tạo nhầm đơn" }),
      }),
      { params: Promise.resolve({ id: "ord-pending-cancel" }) }
    );
    expect(cancelRes.status).toBe(200);
    expect(mockState.orders.find((o) => o.id === "ord-pending-cancel")?.status).toBe("CANCELLED");

    // B2-15 resolve unmatched -> creates new order & keeps unmatched row intact (never delete P2-50)
    const resolveRes = await superResolveUnmatchedPost(
      new NextRequest("http://localhost/api/super/billing/unmatched/unm-1/resolve", {
        method: "POST",
        body: JSON.stringify({
          action: "APPLY_TO_NEW_ORDER",
          tenantId: t.id,
          kind: "SUBSCRIPTION",
          plan: "STANDARD",
          cycle: "MONTHLY",
          note: "Áp dụng khoản tiền muộn sang đơn mới",
        }),
      }),
      { params: Promise.resolve({ id: "unm-1" }) }
    );
    expect(resolveRes.status).toBe(200);
    expect(mockState.unmatchedPayments).toHaveLength(1);
    expect(mockState.unmatchedPayments[0].status).toBe("RESOLVED_APPLIED");

    // B2-18 & B2-19 Promo CRUD + lock after redemption (§2.5)
    const promoCreateRes = await superPromosPost(
      new NextRequest("http://localhost/api/super/billing/promo-codes", {
        method: "POST",
        body: JSON.stringify({
          code: "TEST50",
          discountType: "PERCENT",
          discountValue: 50,
          maxUses: 10,
        }),
      })
    );
    expect(promoCreateRes.status).toBe(201);
    const createdPromo = (await promoCreateRes.json()).promoCode;

    // Simulate redemption -> lock rule triggers
    mockState.promoRedemptions.push({
      id: "red-1",
      promoCodeId: createdPromo.id,
      tenantId: t.id,
      orderId: "ord-pending-1",
      discountAmountVnd: 49500,
    });
    const promoLockFail = await superPromoPatch(
      new NextRequest(`http://localhost/api/super/billing/promo-codes/${createdPromo.id}`, {
        method: "PATCH",
        body: JSON.stringify({ discountValue: 80 }),
      }),
      { params: Promise.resolve({ id: createdPromo.id }) }
    );
    expect(promoLockFail.status).toBe(422);
    expect((await promoLockFail.json()).error.code).toBe("PROMO_LOCKED_AFTER_REDEMPTION");

    const promoExtendOk = await superPromoPatch(
      new NextRequest(`http://localhost/api/super/billing/promo-codes/${createdPromo.id}`, {
        method: "PATCH",
        body: JSON.stringify({ maxUses: 50, isActive: true }),
      }),
      { params: Promise.resolve({ id: createdPromo.id }) }
    );
    expect(promoExtendOk.status).toBe(200);
    expect((await superPromosGet(new NextRequest("http://localhost"))).status).toBe(200);
  });

  it("P2-46: 4-step refunds enforce dynamic threshold from settings, XOR target, 3 complete inputs, & Step 4 EVENT/SUBSCRIPTION reconciliation", async () => {
    const t = seedSelfServeTenant({
      id: "t-ref",
      plan: "PREMIUM",
      planExpiresAt: "2026-12-18T10:00:00.000Z",
    });
    mockState.users.push(
      { id: "sa-1", name: "Admin 1", email: "sa1@picity.vn", role: "SUPER_ADMIN", isActive: true },
      { id: "sa-2", name: "Admin 2", email: "sa2@picity.vn", role: "SUPER_ADMIN", isActive: true }
    );
    mockState.orders.push(
      {
        id: "ord-big",
        tenantId: t.id,
        kind: "SUBSCRIPTION",
        plan: "PREMIUM",
        cycle: "YEARLY",
        orderDisplayCode: "PICITY-20261118-0200",
        amountVnd: 990000,
        paidAmount: 990000,
        status: "PAID",
        paidAt: "2026-11-18T08:00:00.000Z",
        createdAt: "2026-11-18T08:00:00.000Z",
      },
      {
        id: "ord-ev",
        tenantId: t.id,
        kind: "EVENT",
        eventId: "ev-ref-1",
        orderDisplayCode: "PICITY-20261118-0201",
        amountVnd: 29000,
        paidAmount: 29000,
        status: "PAID",
        validUntil: "2026-12-30T16:59:59.000Z",
        paidAt: "2026-11-18T08:30:00.000Z",
        createdAt: "2026-11-18T08:30:00.000Z",
      },
      {
        id: "ord-one-approver",
        tenantId: t.id,
        kind: "SUBSCRIPTION",
        orderDisplayCode: "PICITY-20261118-0202",
        amountVnd: 600000,
        paidAmount: 600000,
        status: "PAID",
        paidAt: "2026-11-18T08:40:00.000Z",
        createdAt: "2026-11-18T08:40:00.000Z",
      }
    );
    mockState.subscriptions.push({
      id: "sub-big",
      tenantId: t.id,
      plan: "PREMIUM",
      cycle: "YEARLY",
      startedAt: "2026-11-18T08:00:00.000Z",
      expiresAt: "2026-12-18T10:00:00.000Z",
      orderId: "ord-big",
      status: "ACTIVE",
    });

    // Step 0: Verify 1-approver mode when refundApprovalThreshold = 0 (Decision #12, 2026-11-19)
    await superSettingsPatch(
      new NextRequest("http://localhost/api/super/billing/settings", {
        method: "PATCH",
        body: JSON.stringify({ refundApprovalThreshold: 0 }),
      })
    );
    const reqOneApproverRes = await superRefundsPost(
      new NextRequest("http://localhost/api/super/billing/refunds", {
        method: "POST",
        body: JSON.stringify({
          orderId: "ord-one-approver",
          amountVnd: 600000,
          reason: "Kiểm tra mặc định 1 người duyệt",
        }),
      })
    );
    expect(reqOneApproverRes.status).toBe(201);
    const singleRef = (await reqOneApproverRes.json()).refund;
    const oneApproveOk = await superRefundDecisionPost(
      new NextRequest(`http://localhost/api/super/billing/refunds/${singleRef.id}/decision`, {
        method: "POST",
        body: JSON.stringify({ decision: "APPROVE" }),
      }),
      { params: Promise.resolve({ id: singleRef.id }) }
    );
    expect(oneApproveOk.status).toBe(200);

    // Configure threshold dynamically via Super Admin API (990k >= 750k -> dual approval required)
    const setRes = await superSettingsPatch(
      new NextRequest("http://localhost/api/super/billing/settings", {
        method: "PATCH",
        body: JSON.stringify({ refundApprovalThreshold: 750000 }),
      })
    );
    expect(setRes.status).toBe(200);
    expect((await superSettingsGet(new NextRequest("http://localhost"))).status).toBe(200);

    // Step 1 XOR violation -> 422
    const badXor = await superRefundsPost(
      new NextRequest("http://localhost/api/super/billing/refunds", {
        method: "POST",
        body: JSON.stringify({ orderId: "ord-big", unmatchedPaymentId: "u1", amountVnd: 1000, reason: "Test invalid XOR" }),
      })
    );
    expect(badXor.status).toBe(422);

    // Step 1 valid for subscription 990k (requested by sa-1)
    const reqBigRes = await superRefundsPost(
      new NextRequest("http://localhost/api/super/billing/refunds", {
        method: "POST",
        body: JSON.stringify({ orderId: "ord-big", amountVnd: 990000, reason: "Khách yêu cầu hoàn năm" }),
      })
    );
    expect(reqBigRes.status).toBe(201);
    const bigRefund = (await reqBigRes.json()).refund;

    // Step 2 self-approval by sa-1 MUST FAIL with 422 SELF_APPROVAL_NOT_ALLOWED
    const selfAppFail = await superRefundDecisionPost(
      new NextRequest(`http://localhost/api/super/billing/refunds/${bigRefund.id}/decision`, {
        method: "POST",
        body: JSON.stringify({ decision: "APPROVE" }),
      }),
      { params: Promise.resolve({ id: bigRefund.id }) }
    );
    expect(selfAppFail.status).toBe(422);
    expect((await selfAppFail.json()).error.code).toBe("SELF_APPROVAL_NOT_ALLOWED");

    // 2nd Super Admin (sa-2) approves cleanly
    mockState.actor.userId = "sa-2";
    const secondAppOk = await superRefundDecisionPost(
      new NextRequest(`http://localhost/api/super/billing/refunds/${bigRefund.id}/decision`, {
        method: "POST",
        body: JSON.stringify({ decision: "APPROVE" }),
      }),
      { params: Promise.resolve({ id: bigRefund.id }) }
    );
    expect(secondAppOk.status).toBe(200);

    // Step 3 requires 3 proofs (missing file rejected 422)
    const missingFileFd = new FormData();
    missingFileFd.append("refundRef", "VCB-REF-1");
    missingFileFd.append("completedAt", "2026-11-18T10:00:00.000Z");
    const missingFileRes = await superRefundCompletePost(
      new NextRequest(`http://localhost/api/super/billing/refunds/${bigRefund.id}/complete`, {
        method: "POST",
        body: missingFileFd,
      }),
      { params: Promise.resolve({ id: bigRefund.id }) }
    );
    expect(missingFileRes.status).toBe(422);

    // Valid PDF upload -> Step 4 ends subscription, shortens planExpiresAt, uploads evidence, emails user
    const okFd = new FormData();
    okFd.append("refundRef", "VCB-REF-990000");
    okFd.append("completedAt", "2026-11-18T10:00:00.000Z");
    okFd.append("file", new File([Buffer.from("%PDF-1.4 fake receipt bytes")], "proof.pdf", { type: "application/pdf" }));
    const compOk = await superRefundCompletePost(
      new NextRequest(`http://localhost/api/super/billing/refunds/${bigRefund.id}/complete`, {
        method: "POST",
        body: okFd,
      }),
      { params: Promise.resolve({ id: bigRefund.id }) }
    );
    expect(compOk.status).toBe(200);
    expect(mockState.subscriptions[0].status).toBe("ENDED");
    expect(mockState.tenants[0].planExpiresAt).toBe("2026-11-18T10:00:00.000Z");
    expect(mockState.uploadedEvidence).toHaveLength(1);
    expect(mockState.sentEmails.some((m) => m.subject.includes("hoàn tiền"))).toBe(true);

    // Also test B2-23 list + signed URL + EVENT order coverage revocation
    const evRefRes = await superRefundsPost(
      new NextRequest("http://localhost/api/super/billing/refunds", {
        method: "POST",
        body: JSON.stringify({ orderId: "ord-ev", amountVnd: 29000, reason: "Huỷ sự kiện hoàn lẻ" }),
      })
    );
    const evRefund = (await evRefRes.json()).refund;
    // 29k < 750k threshold -> same sa-2 can self-approve!
    expect(
      (
        await superRefundDecisionPost(
          new NextRequest("http://localhost", {
            method: "POST",
            body: JSON.stringify({ decision: "APPROVE" }),
          }),
          { params: Promise.resolve({ id: evRefund.id }) }
        )
      ).status
    ).toBe(200);
    const evFd = new FormData();
    evFd.append("refundRef", "VCB-EV-29K");
    evFd.append("completedAt", "2026-11-18T10:00:00.000Z");
    evFd.append("file", new File([Buffer.from("%PDF-1.4 ok")], "ev.pdf", { type: "application/pdf" }));
    await superRefundCompletePost(
      new NextRequest("http://localhost", { method: "POST", body: evFd }),
      { params: Promise.resolve({ id: evRefund.id }) }
    );
    expect(mockState.orders.find((o) => o.id === "ord-ev")?.validUntil).toBe(
      "2026-11-18T10:00:00.000Z"
    );

    const listRefRes = await superRefundsGet(new NextRequest("http://localhost/api/super/billing/refunds"));
    expect(listRefRes.status).toBe(200);
    const listRefJson = await listRefRes.json();
    const completedBig = listRefJson.refunds.find((r: any) => r.orderId === "ord-big");
    expect(completedBig?.evidenceSignedUrl).toContain("https://signed.mock/");
    expect(listRefJson.singleAdminWarning).toBe(false);
  });

  it("P2-36, P2-43, P2-47, P2-48: Feature grant revoke email, zero-PII rejection counter & unified poweredBy branding", async () => {
    const t = seedSelfServeTenant({
      id: "t-brand",
      plan: "STANDARD",
      registrationSource: "TRIAL",
      planExpiresAt: "2026-11-25T00:00:00.000Z", // TRIAL
    });

    // Feature grant & revoke (§3.5)
    const gRes = await superGrantsPost(
      new NextRequest("http://localhost/api/super/billing/grants", {
        method: "POST",
        body: JSON.stringify({ tenantId: t.id, feature: "WEBHOOK", reason: "Dùng thử CRM" }),
      })
    );
    expect(gRes.status).toBe(201);
    const grantId = (await gRes.json()).grant.id;
    expect((await superGrantsGet(new NextRequest("http://localhost"))).status).toBe(200);

    const delRes = await superGrantsDelete(
      new NextRequest("http://localhost/api/super/billing/grants", {
        method: "DELETE",
        body: JSON.stringify({ grantId, revokeReason: "Hết thời gian thử" }),
      })
    );
    expect(delRes.status).toBe(200);
    expect(mockState.sentEmails.some((m) => m.subject.includes("thu hồi quyền"))).toBe(true);

    // Zero-PII aggregate rejection counter (§3.6, P2-43)
    await incrementEventRejectionCount("ev-full-1");
    await incrementEventRejectionCount("ev-full-1");
    const rej = await getEventRejectionCount("ev-full-1");
    expect(rej.rejectedCount).toBe(2);
    expect(Object.keys(rej).sort()).toEqual(["lastRejectedAt", "rejectedCount"]);

    // Powered-by branding (§5.6, P2-47, P2-48)
    const trialBrand = resolvePoweredByBrandingSync({
      tenant: { ...t, hasPaidSubscription: false },
      poweredByText: "Check-in bởi Acme",
      billingEnabled: true,
    });
    expect(trialBrand.visible).toBe(true);
    expect(trialBrand.text).toBe("Check-in bởi Acme");
    expect(trialBrand.removalBenefitLabel).toBe("Gỡ dòng 'Check-in bởi Acme'");

    const paidBrand = resolvePoweredByBrandingSync({
      tenant: { ...t, hasPaidSubscription: true, planExpiresAt: "2026-12-20T00:00:00.000Z" },
      poweredByText: formatPoweredByLabel(null),
      billingEnabled: true,
    });
    expect(paidBrand.visible).toBe(false);
  });

  it("P2-30 & P2-54: GA4 server event sanitizes PII & anti-abuse hashes deleted tenant into permanent trial_abuse_records", async () => {
    process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID = "G-TEST1234";
    process.env.GA4_API_SECRET = "ga4-secret";
    setTrackingFetchForTests(async (_url, init) => {
      mockState.ga4Events.push(JSON.parse(String(init?.body || "{}")));
      return { ok: true } as Response;
    });

    await trackServerEvent({
      name: "first_checkin",
      clientId: "t-ga4",
      params: { event_kind: "LE_MO_BAN", email: "leak@test.vn", phone: "0909000111" },
    });
    expect(mockState.ga4Events).toHaveLength(1);
    expect(mockState.ga4Events[0].events[0].params.email).toBeUndefined();
    expect(mockState.ga4Events[0].events[0].params.phone).toBeUndefined();

    // Anti-abuse record upon tenant deletion (§12, P2-54)
    await recordTrialAbuseForDeletedTenant({
      tenantId: "t-deleted-1",
      contactEmail: "n.g.u.y.e.n+spam@googlemail.com",
      contactPhone: "0988777666",
      reason: "PDPL deletion test",
    });
    expect(mockState.trialAbuseRecords).toHaveLength(1);
    expect(JSON.stringify(mockState.trialAbuseRecords[0])).not.toContain("nguyen");
    expect(mockState.trialAbuseRecords[0].emailHash).toBe(
      hashNormalizedIdentifier(normalizeCanonicalTrialEmail("nguyen@gmail.com"))
    );

    const risk = await assessTrialSignupRisk({
      email: "n.g.u.y.e.n+retry@gmail.com",
      normalizedEmail: normalizeCanonicalTrialEmail("n.g.u.y.e.n+retry@gmail.com"),
      normalizedPhone: "+84988777666",
      ipHash: "ip-hash-1",
    });
    expect(risk.matchedAbuseRecord).toBe(true);
    expect(risk.level).toBe("HIGH");
    expect(risk.flags).toContain("PREVIOUSLY_DELETED_ABUSE_RECORD");
  });

  it("P2-55 & P2-56: Static compliance — migration 0023, no B2-08/B2-09/B2-16, no Date.now/new Date in lib/billing, no LOCKED/Zalo", () => {
    const migPath = path.resolve(
      process.cwd(),
      "supabase",
      "migrations",
      "0023_billing_management_refunds_abuse.sql"
    );
    const migSql = fs.readFileSync(migPath, "utf8");
    expect(migSql).toContain("tenant_feature_grants");
    expect(migSql).toContain("refunds");
    expect(migSql).toContain("event_rejection_counts");
    expect(migSql).toContain("trial_abuse_records");
    expect(migSql).toContain("refund-evidence");
    expect(migSql).toContain("REVOKE DELETE ON public.refunds");
    expect(migSql).toContain("poweredByText");

    // B2-08, B2-09 (cancel/downgrade), B2-16 (referral) MUST NOT exist
    expect(fs.existsSync(path.resolve(process.cwd(), "app/api/billing/cancel/route.ts"))).toBe(false);
    expect(fs.existsSync(path.resolve(process.cwd(), "app/api/billing/downgrade/route.ts"))).toBe(false);
    expect(fs.existsSync(path.resolve(process.cwd(), "app/api/billing/referral/route.ts"))).toBe(false);

    // No raw Date.now() or new Date() inside lib/billing/* except clock.ts
    const billingDir = path.resolve(process.cwd(), "lib", "billing");
    for (const file of fs.readdirSync(billingDir)) {
      if (!file.endsWith(".ts") || file === "clock.ts") continue;
      const src = fs.readFileSync(path.join(billingDir, file), "utf8");
      expect(src, `Forbidden new Date() / Date.now() in lib/billing/${file}`).not.toMatch(
        /\b(new Date|Date\.now)\b/
      );
      expect(src, `Forbidden Zalo mention in lib/billing/${file}`).not.toMatch(/\b(Zalo|ZNS|ZCA)\b/i);
    }

    // Check registration form & dashboard upgrades text
    const regForm = fs.readFileSync(
      path.resolve(process.cwd(), "components/registration-form.tsx"),
      "utf8"
    );
    expect(regForm).toContain("Sự kiện đã đủ chỗ");
    expect(regForm).toContain("Nâng cấp để nhận thêm khách");

    const guidePage = fs.readFileSync(
      path.resolve(process.cwd(), "app/admin/guide/page.tsx"),
      "utf8"
    );
    expect(guidePage).toContain("Danh sách dự phòng đã in / PDF");
  });
});
