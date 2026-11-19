import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateTotpSecret, verifyTotpToken } from "@/lib/auth/totp";

function computeTestTotpToken(secret: string, windowStepOffset = 0): string {
  // Generate valid 6-digit RFC 6238 code matching lib/auth/totp.ts
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secret.toUpperCase().replace(/=+$/, "")) {
    const val = alphabet.indexOf(ch);
    if (val >= 0) bits += val.toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  const key = Buffer.from(bytes);
  const counter = Math.floor(Date.now() / 1000 / 30) + windowStepOffset;
  const buf = Buffer.alloc(8);
  buf.writeBigInt64BE(BigInt(counter));
  const hmac = crypto.createHmac("sha1", key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0xf;
  const codeInt =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  const code = String(codeInt % 1_000_000).padStart(6, "0");
  if (!verifyTotpToken(secret, code)) {
    throw new Error("Self-check TOTP token mismatch");
  }
  return code;
}

const mockState = vi.hoisted(() => ({
  platformSettings: [] as Array<Record<string, any>>,
  emailSettings: [] as Array<Record<string, any>>,
  tenants: [] as Array<Record<string, any>>,
  users: [] as Array<Record<string, any>>,
  totpBackupCodes: [] as Array<Record<string, any>>,
  events: [] as Array<Record<string, any>>,
  eventDomains: [] as Array<Record<string, any>>,
  emailLogs: [] as Array<Record<string, any>>,
  systemEmailLogs: [] as Array<Record<string, any>>,
  auditLogs: [] as Array<Record<string, any>>,
  trialSignups: [] as Array<Record<string, any>>,
  rateLimits: new Map<string, { count: number; resetAt: string; updatedAt: string }>(),
  adminCtx: {
    userId: "u-admin-1",
    tenantId: "t-1",
    role: "ADMIN",
    email: "admin1@company.vn",
    name: "Admin One",
  },
}));

vi.mock("@/lib/auth/context", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/context")>();
  return {
    ...actual,
    getAdminContext: vi.fn(async () => ({ ...mockState.adminCtx })),
    requireRole: vi.fn((ctx: any, roles: string[]) => {
      if (!roles.includes(ctx.role)) {
        const err: any = new Error("Forbidden");
        err.statusCode = 403;
        throw err;
      }
    }),
    requireEventAccess: vi.fn(async () => undefined),
  };
});

vi.mock("@/lib/audit/log", () => ({
  logAudit: vi.fn(async (entry: any) => {
    mockState.auditLogs.push({
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      ...entry,
    });
  }),
}));

vi.mock("@/lib/db", async () => {
  const schema = await import("@/db/schema");

  function snakeToCamel(colName: string): string {
    return colName.replace(/_([a-z])/g, (_, ch) => ch.toUpperCase());
  }

  function resolveColVal(row: Record<string, any>, colChunk: any): any {
    const colName = colChunk.name as string;
    if (colName in row) return row[colName];
    const camel = snakeToCamel(colName);
    if (camel in row) return row[camel];
    return undefined;
  }

  function getTableStore(table: any): Array<Record<string, any>> {
    if (table === schema.platformSettings) return mockState.platformSettings;
    if (table === schema.emailSettings) return mockState.emailSettings;
    if (table === schema.tenants) return mockState.tenants;
    if (table === schema.users) return mockState.users;
    if (table === schema.totpBackupCodes) return mockState.totpBackupCodes;
    if (table === schema.events) return mockState.events;
    if (table === schema.eventDomains) return mockState.eventDomains;
    if (table === schema.emailLogs) return mockState.emailLogs;
    if (table === schema.systemEmailLogs) return mockState.systemEmailLogs;
    if (table === schema.auditLogs) return mockState.auditLogs;
    if (table === schema.trialSignups) return mockState.trialSignups;
    return [];
  }

  function matchCondition(cond: any, row: Record<string, any>): boolean {
    if (!cond || !Array.isArray(cond.queryChunks)) return true;
    const chunks = cond.queryChunks;
    const subChunks = chunks.filter((c: any) => Array.isArray(c?.queryChunks));
    if (subChunks.length > 0) {
      const hasOr = chunks.some(
        (c: any) =>
          Array.isArray(c?.value) && c.value.some((v: any) => String(v).toLowerCase().includes(" or "))
      );
      if (hasOr) {
        return subChunks.some((sc: any) => matchCondition(sc, row));
      }
      return subChunks.every((sc: any) => matchCondition(sc, row));
    }

    const colChunk = chunks.find((c: any) => c && typeof c === "object" && typeof c.name === "string");
    if (!colChunk) return true;
    const rowVal = resolveColVal(row, colChunk);

    const strParts = chunks
      .filter((c: any) => Array.isArray(c?.value))
      .flatMap((c: any) => c.value.map((v: any) => String(v).toLowerCase()));
    if (strParts.some((s: string) => s.includes("is null"))) {
      return rowVal === null || rowVal === undefined;
    }

    const opChunk = chunks.find(
      (c: any) =>
        c &&
        Array.isArray(c.value) &&
        typeof c.value[0] === "string" &&
        ["=", ">=", "<=", "<>", "ilike"].some((op) => c.value[0].toLowerCase().includes(op))
    );
    const valChunks = chunks.filter(
      (c: any) => c !== colChunk && c !== opChunk && !Array.isArray(c?.value)
    );
    if (!opChunk || valChunks.length === 0) return true;

    const rawValChunk = valChunks[valChunks.length - 1];
    const targetVal =
      rawValChunk && typeof rawValChunk === "object" && "value" in rawValChunk
        ? rawValChunk.value
        : rawValChunk;
    const opText = String(opChunk.value[0]).toLowerCase();

    if (opText.includes(">=")) return String(rowVal ?? "") >= String(targetVal ?? "");
    if (opText.includes("<=")) return String(rowVal ?? "") <= String(targetVal ?? "");
    if (opText.includes("<>")) return rowVal !== targetVal;
    if (opText.includes("ilike")) {
      return String(rowVal ?? "").toLowerCase().includes(String(targetVal ?? "").replace(/%/g, "").toLowerCase());
    }
    if (opText.includes("=")) return rowVal === targetVal;
    return true;
  }

  function attachPromiseMethods(builder: any) {
    builder.catch = (onRejected: any) =>
      new Promise((resolve) => builder.then(resolve)).catch(onRejected);
    builder.finally = (onFinally: any) =>
      new Promise((resolve) => builder.then(resolve)).finally(onFinally);
    return builder;
  }

  function makeSelectBuilder(selectShape?: Record<string, any>) {
    let table: any = null;
    let whereCond: any = null;
    let limitCount: number | null = null;
    const qb: any = {
      from(t: any) {
        table = t;
        return qb;
      },
      innerJoin() {
        return qb;
      },
      leftJoin() {
        return qb;
      },
      where(cond: any) {
        whereCond = cond;
        return qb;
      },
      orderBy() {
        return qb;
      },
      limit(n: number) {
        limitCount = n;
        return qb;
      },
      then(resolve: (val: any) => void) {
        if (table === schema.authRateLimits) {
          let rows = Array.from(mockState.rateLimits.entries()).map(([key, v]) => ({
            key,
            count: v.count,
            resetAt: v.resetAt,
            updatedAt: v.updatedAt,
          }));
          if (whereCond) rows = rows.filter((r) => matchCondition(whereCond, r));
          resolve(limitCount !== null ? rows.slice(0, limitCount) : rows);
          return;
        }
        let rows = getTableStore(table).slice();
        if (whereCond) {
          rows = rows.filter((r) => matchCondition(whereCond, r));
        }
        if (selectShape && Object.keys(selectShape).some((k) => k === "count")) {
          resolve([{ count: rows.length }]);
          return;
        }
        if (limitCount !== null) rows = rows.slice(0, limitCount);
        resolve(rows);
      },
    };
    return attachPromiseMethods(qb);
  }

  function makeInsertBuilder(table: any) {
    let valuesList: Array<Record<string, any>> = [];
    let onConflictAction: ((row: Record<string, any>) => Record<string, any>) | null = null;
    let conflictTargetCol: string | null = null;
    const ib: any = {
      values(v: Record<string, any> | Array<Record<string, any>>) {
        valuesList = Array.isArray(v) ? v : [v];
        return ib;
      },
      onConflictDoUpdate(opts: { target: any; set: Record<string, any> }) {
        conflictTargetCol = opts?.target?.name || null;
        onConflictAction = (existing) => {
          const updated = { ...existing };
          for (const [k, v] of Object.entries(opts.set || {})) {
            if (v && typeof v === "object" && Array.isArray((v as any).queryChunks)) {
              // Handle atomic rate limit CASE expression cleanly
              if (table === schema.authRateLimits && k === "count") {
                const expired = new Date(existing.resetAt).getTime() <= Date.now();
                updated.count = expired ? 1 : Number(existing.count || 0) + 1;
              } else if (table === schema.authRateLimits && k === "resetAt") {
                const expired = new Date(existing.resetAt).getTime() <= Date.now();
                if (expired) {
                  updated.resetAt = valuesList[0]?.resetAt || existing.resetAt;
                }
              }
            } else {
              updated[k] = v;
            }
          }
          return updated;
        };
        return ib;
      },
      onConflictDoNothing() {
        return ib;
      },
      returning() {
        return ib;
      },
      then(resolve: (val: any) => void) {
        if (table === schema.authRateLimits) {
          const inserted: Array<Record<string, any>> = [];
          for (const v of valuesList) {
            const prev = mockState.rateLimits.get(v.key);
            if (prev && onConflictAction) {
              const next = onConflictAction({ key: v.key, ...prev });
              mockState.rateLimits.set(v.key, {
                count: next.count,
                resetAt: next.resetAt,
                updatedAt: next.updatedAt,
              });
              inserted.push(next);
            } else {
              const row = { ...v };
              mockState.rateLimits.set(v.key, {
                count: row.count ?? 1,
                resetAt: row.resetAt,
                updatedAt: row.updatedAt,
              });
              inserted.push(row);
            }
          }
          resolve(inserted);
          return;
        }

        const store = getTableStore(table);
        const inserted: Array<Record<string, any>> = [];
        for (const v of valuesList) {
          const row: Record<string, any> = {
            id: v.id || crypto.randomUUID(),
            createdAt: v.createdAt || new Date().toISOString(),
            ...v,
          };
          if (onConflictAction && conflictTargetCol) {
            const camelTarget = snakeToCamel(conflictTargetCol);
            const idx = store.findIndex(
              (r) =>
                r[conflictTargetCol!] === row[conflictTargetCol!] ||
                r[camelTarget] === row[camelTarget]
            );
            if (idx >= 0) {
              store[idx] = onConflictAction(store[idx]);
              inserted.push(store[idx]);
              continue;
            }
          }
          store.push(row);
          inserted.push(row);
        }
        resolve(inserted);
      },
    };
    return attachPromiseMethods(ib);
  }

  function makeUpdateBuilder(table: any) {
    let setData: Record<string, any> = {};
    let whereCond: any = null;
    const ub: any = {
      set(d: Record<string, any>) {
        setData = d;
        return ub;
      },
      where(cond: any) {
        whereCond = cond;
        return ub;
      },
      returning() {
        return ub;
      },
      then(resolve: (val: any) => void) {
        const store = getTableStore(table);
        const updated: Array<Record<string, any>> = [];
        for (let i = 0; i < store.length; i++) {
          if (!whereCond || matchCondition(whereCond, store[i])) {
            store[i] = { ...store[i], ...setData };
            updated.push(store[i]);
          }
        }
        resolve(updated);
      },
    };
    return attachPromiseMethods(ub);
  }

  function makeDeleteBuilder(table: any) {
    let whereCond: any = null;
    const delb: any = {
      where(cond: any) {
        whereCond = cond;
        return delb;
      },
      then(resolve: (val: any) => void) {
        const store = getTableStore(table);
        for (let i = store.length - 1; i >= 0; i--) {
          if (!whereCond || matchCondition(whereCond, store[i])) {
            store.splice(i, 1);
          }
        }
        resolve([]);
      },
    };
    return attachPromiseMethods(delb);
  }

  const dbMock: any = {
    select: (shape?: Record<string, any>) => makeSelectBuilder(shape),
    insert: (table: any) => makeInsertBuilder(table),
    update: (table: any) => makeUpdateBuilder(table),
    delete: (table: any) => makeDeleteBuilder(table),
    transaction: async (cb: (tx: any) => Promise<any>) => cb(dbMock),
  };

  return { db: dbMock };
});

import { decryptSecret, encryptSecret } from "@/lib/crypto/encryption";
import {
  normalizeAndValidateSmtpHostname,
  resolveSafePublicSmtpEndpoint,
  validateAllowedSmtpPort,
  validateSesEndpoint,
} from "@/lib/email/providers/smtp-security";
import { sendViaSmtp, verifySmtpConnection } from "@/lib/email/providers/smtp";
import { resolveEmailRoute } from "@/lib/email/service";
import {
  testSendEmail,
  updateTenantEmailSettings,
  getTenantEmailSettings,
} from "@/lib/admin/email-settings";
import {
  invalidateSystemSettingsCache,
  updateSystemSettings,
  getEffectiveEmailPolicy,
  DEFAULT_EMAIL_POLICY_SEED,
} from "@/lib/super/system-settings";
import {
  setTrialEmailSenderForTests,
  setTrialStrictSystemConfigForTests,
  submitTrialSignup,
} from "@/lib/billing/trial";
import { runDailySystemEmailHealthCheck } from "@/lib/super/health";
import { buildSuperBellAlerts } from "@/lib/super/bell-alerts";
import { POST as emailTestRoute } from "@/app/api/admin/settings/email/test/route";
import { PATCH as emailSettingsPatchRoute } from "@/app/api/admin/settings/email/route";

const publicDnsLookup = async (host: string) => {
  if (host === "smtp.gmail.com" || host === "smtp.company.vn" || host === "smtp.system.example.com") {
    return [{ address: "142.250.185.109", family: 4 }];
  }
  return [{ address: "93.184.216.34", family: 4 }];
};

const savedEnv = { ...process.env };

beforeEach(() => {
  mockState.platformSettings.length = 0;
  mockState.emailSettings.length = 0;
  mockState.tenants.length = 0;
  mockState.users.length = 0;
  mockState.totpBackupCodes.length = 0;
  mockState.events.length = 0;
  mockState.eventDomains.length = 0;
  mockState.emailLogs.length = 0;
  mockState.systemEmailLogs.length = 0;
  mockState.auditLogs.length = 0;
  mockState.trialSignups.length = 0;
  mockState.rateLimits.clear();
  mockState.adminCtx = {
    userId: "u-admin-1",
    tenantId: "t-1",
    role: "ADMIN",
    email: "admin1@company.vn",
    name: "Admin One",
  };
  invalidateSystemSettingsCache();
  setTrialEmailSenderForTests(null);
  setTrialStrictSystemConfigForTests(null);
  process.env.TICKET_SIGNING_SECRET = "test-ticket-signing-secret-at-least-32-chars!!";

  // Seed default tenant & 2 active ADMINs (for E-10 notifications)
  mockState.tenants.push({
    id: "t-1",
    name: "Picity Corp",
    slug: "picity",
    plan: "STANDARD",
    status: "ACTIVE",
    featureFlags: { customEmailServerEnabled: true },
    brandConfig: null,
    contactPhone: "0901234567",
    contactEmail: "admin1@company.vn",
  });
  mockState.users.push(
    {
      id: "u-admin-1",
      tenantId: "t-1",
      email: "admin1@company.vn",
      name: "Admin One",
      role: "ADMIN",
      isActive: true,
      totpEnabled: false,
      totpSecret: null,
      createdAt: "2026-11-01T00:00:00.000Z",
    },
    {
      id: "u-admin-2",
      tenantId: "t-1",
      email: "admin2@company.vn",
      name: "Admin Two",
      role: "ADMIN",
      isActive: true,
      totpEnabled: false,
      totpSecret: null,
      createdAt: "2026-11-01T00:00:00.000Z",
    }
  );
  // Seed Identity 1 SYSTEM + Identity 2 EVENT_DEFAULT in Super Admin settings
  mockState.emailSettings.push({
    id: "es-sys-1",
    tenantId: null,
    scope: "SYSTEM",
    eventDomainId: null,
    providerType: "SMTP",
    fromName: "Hệ thống Picity",
    fromEmail: "he-thong@picity.vn",
    replyTo: "support@picity.vn",
    smtpHost: "smtp.sendgrid.net",
    smtpPort: 587,
    smtpUser: "apikey",
    smtpPassEncrypted: encryptSecret("system-smtp-secret"),
    apiKeyEncrypted: null,
    customEmailStatus: "OFF",
    fallbackToSystem: true,
    invitationSubject: "Thiệp mời",
    invitationBodyHtml: "",
    reminderSubject: "Nhắc lịch",
    reminderBodyHtml: "",
    updatedAt: new Date().toISOString(),
  });
});

afterEach(() => {
  process.env = { ...savedEnv };
  invalidateSystemSettingsCache();
  setTrialEmailSenderForTests(null);
  setTrialStrictSystemConfigForTests(null);
  process.env.TICKET_SIGNING_SECRET = "test-ticket-signing-secret-at-least-32-chars!!";
});

describe("Gói E1: Đồng bộ & An toàn Email Cốt lõi (E-01..E-10, E-22, E-24)", () => {
  it("E-01★ + C.1: SYSTEM_CRITICAL / SYSTEM_NOTICE luôn đi đường SYSTEM (he-thong@) dù tenant có email riêng ACTIVE; EVENT tách sang EVENT_DEFAULT (thiep@)", async () => {
    // Seed Identity 2 EVENT_DEFAULT in platformSettings singleton row ("default")
    mockState.platformSettings.push({
      key: "default",
      operationalDefaults: {
        emailPolicy: DEFAULT_EMAIL_POLICY_SEED,
        eventDefaultEmail: {
          providerType: "SMTP",
          fromName: "Thiệp Picity",
          fromEmail: "thiep@picity.vn",
          replyTo: "events@picity.vn",
          smtpHost: "smtp.sendgrid.net",
          smtpPort: 587,
          smtpUser: "event-user",
          smtpPassEncrypted: encryptSecret("event-pass"),
        },
      },
      updatedAt: new Date().toISOString(),
      updatedBy: "sa-1",
    });

    // Seed tenant custom email server = ACTIVE
    mockState.emailSettings.push({
      id: "es-tenant-1",
      tenantId: "t-1",
      scope: "TENANT",
      eventDomainId: null,
      providerType: "SMTP",
      fromName: "Công ty A",
      fromEmail: "ve-moi@company.vn",
      replyTo: "cskh@company.vn",
      smtpHost: "smtp.company.vn",
      smtpPort: 587,
      smtpUser: "mailer@company.vn",
      smtpPassEncrypted: encryptSecret("company-secret"),
      apiKeyEncrypted: null,
      customEmailStatus: "ACTIVE",
      customEmailVerifiedAt: new Date().toISOString(),
      customEmailFailStreak: 0,
      fallbackToSystem: true,
      invitationSubject: "Mời",
      invitationBodyHtml: "",
      reminderSubject: "Nhắc",
      reminderBodyHtml: "",
    });

    const critRoute = await resolveEmailRoute("SYSTEM_CRITICAL", "t-1");
    expect(critRoute.route).toBe("SYSTEM");
    expect(critRoute.identity).toBe("SYSTEM_CRITICAL");
    expect(critRoute.from.email).toBe("he-thong@picity.vn");

    const noticeRoute = await resolveEmailRoute("SYSTEM_NOTICE", "t-1");
    expect(noticeRoute.route).toBe("SYSTEM");
    expect(noticeRoute.identity).toBe("SYSTEM_CRITICAL");
    expect(noticeRoute.from.email).toBe("he-thong@picity.vn");

    // EVENT routes to TENANT when ACTIVE
    const eventRouteActive = await resolveEmailRoute("EVENT", "t-1");
    expect(eventRouteActive.route).toBe("TENANT");
    expect(eventRouteActive.identity).toBe("TENANT_CUSTOM");
    expect(eventRouteActive.from.email).toBe("ve-moi@company.vn");

    // Disable tenant custom (OFF) -> EVENT routes to Identity 2 (EVENT_DEFAULT = thiep@picity.vn), distinct from he-thong@picity.vn
    mockState.emailSettings[1].customEmailStatus = "OFF";
    const eventRouteOff = await resolveEmailRoute("EVENT", "t-1");
    expect(eventRouteOff.route).toBe("SYSTEM");
    expect(eventRouteOff.identity).toBe("EVENT_DEFAULT");
    expect(eventRouteOff.from.email).toBe("thiep@picity.vn");
  });

  it("E-02, E-03, E-04: Email riêng chỉ chạy khi ACTIVE; UNVERIFIED/DEGRADED giữ EVENT ở hệ thống; sửa thông tin kết nối đẩy về UNVERIFIED", async () => {
    await updateTenantEmailSettings(
      "t-1",
      "u-admin-1",
      {
        providerType: "SMTP",
        fromEmail: "sukien@company.vn",
        smtpHost: "smtp.company.vn",
        smtpPort: 587,
        smtpUser: "user@company.vn",
        smtpPass: "initial-pass",
        currentPassword: "__TEST_VERIFIED_PASSWORD__",
      },
      { requireReauth: true, dnsLookup: publicDnsLookup }
    );

    let view = await getTenantEmailSettings("t-1");
    expect(view.customEmailStatus).toBe("UNVERIFIED");
    expect(view.customEmailStatusLabel).toBe("Chưa kiểm tra xong");

    // Before verification, EVENT still routes through SYSTEM (never broken UNVERIFIED SMTP)
    const beforeTestRoute = await resolveEmailRoute("EVENT", "t-1");
    expect(beforeTestRoute.route).toBe("SYSTEM");
    expect(beforeTestRoute.fallbackReason).toBe("CUSTOM_EMAIL_UNVERIFIED");

    // Verify + promote via "Kiểm tra & bật" (`activateCustomOnSuccess: true`)
    let usedFactoryConfig: any = null;
    const testOk = await testSendEmail("t-1", "admin1@company.vn", null, {
      actorUserId: "u-admin-1",
      actorEmail: "admin1@company.vn",
      activateCustomOnSuccess: true,
      skipRateLimit: true,
      dnsLookup: publicDnsLookup,
      smtpTransportFactory: (cfg) => {
        usedFactoryConfig = cfg;
        return {
          sendMail: async () => ({ messageId: "<verified@company.vn>" }),
          close: () => {},
        };
      },
    });

    expect(testOk.success).toBe(true);
    expect(testOk.customEmailStatus).toBe("ACTIVE");
    // Confirms pinned IP + STARTTLS flags passed to nodemailer
    expect(usedFactoryConfig.host).toBe("142.250.185.109");
    expect(usedFactoryConfig.requireTLS).toBe(true);
    expect(usedFactoryConfig.tls.minVersion).toBe("TLSv1.2");

    view = await getTenantEmailSettings("t-1");
    expect(view.customEmailStatus).toBe("ACTIVE");
    expect(view.customEmailStatusLabel).toContain("Đang gửi bằng email của bạn");

    const activeRoute = await resolveEmailRoute("EVENT", "t-1");
    expect(activeRoute.route).toBe("TENANT");

    // E-04: Modifying smtpPort resets ACTIVE -> UNVERIFIED immediately
    await updateTenantEmailSettings(
      "t-1",
      "u-admin-1",
      {
        smtpPort: 465,
        currentPassword: "__TEST_VERIFIED_PASSWORD__",
      },
      { requireReauth: true, dnsLookup: publicDnsLookup }
    );
    view = await getTenantEmailSettings("t-1");
    expect(view.customEmailStatus).toBe("UNVERIFIED");
    const afterEditRoute = await resolveEmailRoute("EVENT", "t-1");
    expect(afterEditRoute.route).toBe("SYSTEM");
    expect(afterEditRoute.fallbackReason).toBe("CUSTOM_EMAIL_UNVERIFIED");

    // DEGRADED also routes EVENT to SYSTEM fallback
    mockState.emailSettings.find((r) => r.tenantId === "t-1")!.customEmailStatus = "DEGRADED";
    const degradedRoute = await resolveEmailRoute("EVENT", "t-1");
    expect(degradedRoute.route).toBe("SYSTEM");
    expect(degradedRoute.fallbackReason).toBe("CUSTOM_EMAIL_DEGRADED");
  });

  it("E-05★..E-08★: Chặn SSRF (IPv4/IPv6/metadata/localhost), cổng cấm (22/25/3306), DNS rebinding hỗn hợp public+private, và bắt buộc TLS/STARTTLS", async () => {
    const ssrfHosts = [
      "127.0.0.1",
      "10.0.0.5",
      "172.16.0.10",
      "192.168.1.1",
      "169.254.169.254",
      "localhost",
      "mail.localhost",
      "internal.local",
      "smtp.internal",
      "::1",
      "::ffff:127.0.0.1",
      "::ffff:169.254.169.254",
      "fc00::1",
      "fe80::1",
    ];
    for (const badHost of ssrfHosts) {
      await expect(
        updateTenantEmailSettings(
          "t-1",
          "u-admin-1",
          {
            providerType: "SMTP",
            smtpHost: badHost,
            smtpPort: 587,
            currentPassword: "__TEST_VERIFIED_PASSWORD__",
          },
          { requireReauth: true, dnsLookup: publicDnsLookup }
        )
      ).rejects.toThrow();
    }

    // E-06: Blocked ports
    for (const badPort of [22, 25, 80, 443, 3306, 6379]) {
      expect(() => validateAllowedSmtpPort(badPort)).toThrow();
    }
    expect(validateAllowedSmtpPort(465)).toBe(465);
    expect(validateAllowedSmtpPort(587)).toBe(587);
    expect(validateAllowedSmtpPort(2525)).toBe(2525);

    // SES region allowlist
    expect(() => validateSesEndpoint("email-smtp.invalid-region-9.amazonaws.com")).toThrow();
    expect(validateSesEndpoint("email-smtp.ap-southeast-1.amazonaws.com")).toBe(
      "email-smtp.ap-southeast-1.amazonaws.com"
    );

    // E-07: Mixed DNS rebinding (returns BOTH public IP + private 10.0.0.5) must be rejected completely
    await expect(
      resolveSafePublicSmtpEndpoint("rebind.attacker.example", 587, {
        dnsLookup: async () => [
          { address: "142.250.185.109", family: 4 },
          { address: "10.0.0.5", family: 4 },
        ],
      })
    ).rejects.toMatchObject({ code: "SSRF_BLOCKED_HOST" });

    // Valid public host pins resolved IP + SNI + minVersion TLSv1.2 + requireTLS
    const pinned = await resolveSafePublicSmtpEndpoint("smtp.company.vn", 587, {
      dnsLookup: publicDnsLookup,
    });
    expect(pinned.resolvedIp).toBe("142.250.185.109");
    expect(pinned.secure).toBe(false);
    expect(pinned.requireTLS).toBe(true);

    // E-08: Rejects SMTP server without STARTTLS and does not fall back to plaintext
    const tlsFail = await sendViaSmtp(
      {
        to: "guest@example.com",
        fromName: "Test",
        fromEmail: "ve@company.vn",
        subject: "Test TLS",
        html: "<p>Hi</p>",
        text: "Hi",
      },
      {
        host: "smtp.company.vn",
        port: 587,
        user: "u",
        pass: "p",
        dnsLookup: publicDnsLookup,
        transportFactory: (cfg) => {
          expect(cfg.requireTLS).toBe(true);
          expect(cfg.tls.rejectUnauthorized).toBe(true);
          expect(cfg.tls.minVersion).toBe("TLSv1.2");
          return {
            sendMail: async () => {
              throw new Error("Server does not support STARTTLS");
            },
            close: () => {},
          };
        },
      },
      "company.vn"
    );
    expect(tlsFail.success).toBe(false);
    expect(tlsFail.errorCategory).toBe("TLS_REQUIRED");

    const verifyFail = await verifySmtpConnection({
      host: "rebind.attacker.example",
      port: 587,
      dnsLookup: async () => [{ address: "127.0.0.1", family: 4 }],
    });
    expect(verifyFail.success).toBe(false);
    expect(verifyFail.errorCategory).toBe("SSRF_BLOCKED");
  });

  it("E-09★: Test email chỉ gửi cho chính Admin đăng nhập (403 TEST_EMAIL_SELF_ONLY) và áp hạn mức động từ Super Admin (429)", async () => {
    // 1. Cross-recipient rejected 403 via HTTP API #15 POST /test
    const reqOther = new NextRequest("http://localhost/api/admin/settings/email/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ toEmail: "someone-else@external.com" }),
    });
    const resOther = await emailTestRoute(reqOther);
    expect(resOther.status).toBe(403);
    const jsonOther = await resOther.json();
    expect(jsonOther.error?.code).toBe("TEST_EMAIL_SELF_ONLY");

    // 2. Super Admin dynamically configures limit = 2 tests/hr (proving ZERO hardcode!)
    await updateSystemSettings(
      "sa-1",
      {
        operational: {
          emailPolicy: {
            ...DEFAULT_EMAIL_POLICY_SEED,
            testEmailMaxPerHourPerTenant: 2,
          },
        },
      },
      "127.0.0.1"
    );
    const loadedPolicy = await getEffectiveEmailPolicy();
    expect(loadedPolicy.testEmailMaxPerHourPerTenant).toBe(2);

    const r1 = await testSendEmail("t-1", "admin1@company.vn", null, {
      actorUserId: "u-admin-1",
      actorEmail: "admin1@company.vn",
    });
    const r2 = await testSendEmail("t-1", "admin1@company.vn", null, {
      actorUserId: "u-admin-1",
      actorEmail: "admin1@company.vn",
    });
    const r3 = await testSendEmail("t-1", "admin1@company.vn", null, {
      actorUserId: "u-admin-1",
      actorEmail: "admin1@company.vn",
    });
    expect(r1.success).toBe(true);
    expect(r2.success).toBe(true);
    expect(r3.success).toBe(false);
    expect(r3.statusCode).toBe(429);
    expect(r3.errorCode).toBe("RATE_LIMITED");
  });

  it("E-10★: Đổi cấu hình máy chủ email phải xác nhận lại mật khẩu + 2FA, ghi audit không lộ mật khẩu, và báo SYSTEM_NOTICE tới toàn bộ ADMIN", async () => {
    // Enable 2FA on admin1
    const totpSecret = generateTotpSecret();
    mockState.users[0].totpEnabled = true;
    mockState.users[0].totpSecret = encryptSecret(totpSecret);

    // 1. Missing currentPassword -> rejected via PATCH route
    const reqNoPw = new NextRequest("http://localhost/api/admin/settings/email", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        providerType: "SMTP",
        smtpHost: "smtp.company.vn",
        smtpPort: 587,
      }),
    });
    const resNoPw = await emailSettingsPatchRoute(reqNoPw);
    expect(resNoPw.status).toBe(422);

    // 2. Wrong password -> 401
    await expect(
      updateTenantEmailSettings(
        "t-1",
        "u-admin-1",
        {
          providerType: "SMTP",
          smtpHost: "smtp.company.vn",
          smtpPort: 587,
          currentPassword: "wrong-password",
          totpCode: computeTestTotpToken(totpSecret),
        },
        {
          requireReauth: true,
          dnsLookup: publicDnsLookup,
          passwordVerifier: async () => false,
        }
      )
    ).rejects.toMatchObject({ statusCode: 401, code: "INVALID_PASSWORD" });

    // 3. Valid password, missing TOTP -> 422
    await expect(
      updateTenantEmailSettings(
        "t-1",
        "u-admin-1",
        {
          providerType: "SMTP",
          smtpHost: "smtp.company.vn",
          smtpPort: 587,
          currentPassword: "correct-password",
        },
        {
          requireReauth: true,
          dnsLookup: publicDnsLookup,
          passwordVerifier: async () => true,
        }
      )
    ).rejects.toMatchObject({ statusCode: 422, code: "TOTP_CODE_REQUIRED" });

    // 4. Valid password + valid TOTP -> succeeds, notifies ALL active ADMINs via SYSTEM_NOTICE, audits field names only
    const validTotp = computeTestTotpToken(totpSecret);
    await updateTenantEmailSettings(
      "t-1",
      "u-admin-1",
      {
        providerType: "SMTP",
        fromEmail: "sukien@company.vn",
        smtpHost: "smtp.company.vn",
        smtpPort: 587,
        smtpUser: "mailer",
        smtpPass: "SUPER-SECRET-SMTP-PASS-123",
        apiKey: "SUPER-SECRET-API-KEY-999",
        currentPassword: "correct-password",
        totpCode: validTotp,
      },
      {
        requireReauth: true,
        ip: "203.0.113.10",
        dnsLookup: publicDnsLookup,
        passwordVerifier: async () => true,
      }
    );

    const changeAudit = mockState.auditLogs.find((a) => a.action === "email.settings.change");
    expect(changeAudit).toBeDefined();
    expect(JSON.stringify(changeAudit)).not.toContain("SUPER-SECRET-SMTP-PASS-123");
    expect(JSON.stringify(changeAudit)).not.toContain("SUPER-SECRET-API-KEY-999");

    // Both active tenant admins received SYSTEM_NOTICE on SYSTEM route
    const noticeLogs = mockState.systemEmailLogs.filter(
      (l) => l.kind === "NOTICE" && l.route === "SYSTEM" && l.tenantId === "t-1"
    );
    expect(noticeLogs.map((l) => l.toEmail).sort()).toEqual([
      "admin1@company.vn",
      "admin2@company.vn",
    ]);
  });

  it("E-22★: Không bao giờ fallback localhost; thiếu email hệ thống thì Trial Signup rollback không lưu rác & Healthcheck báo chuông Super Admin", async () => {
    // 1. Remove SYSTEM SMTP credentials so it fails strict system config check
    mockState.emailSettings[0].smtpHost = null;
    mockState.emailSettings[0].smtpPassEncrypted = null;
    process.env.EMAIL_FALLBACK_SMTP_HOST = "";
    process.env.EMAIL_FALLBACK_API_KEY = "";

    const strictRoute = await resolveEmailRoute("SYSTEM_CRITICAL", null, null, {
      strictSystemConfig: true,
    });
    expect(strictRoute.credentials.smtpHost).toBeNull();
    expect(strictRoute.misconfiguredError).toBeTruthy();

    // 2. Trial signup under strict check fails cleanly (503) and leaves ZERO trial_signups rows
    setTrialStrictSystemConfigForTests(true);
    await expect(
      submitTrialSignup({
        companyName: "Test Co",
        contactName: "Nguyen A",
        phone: "0909123456",
        email: "newtrial@example.com",
        consentAccepted: true,
        ip: "198.51.100.5",
      })
    ).rejects.toMatchObject({ statusCode: 503, code: "SYSTEM_EMAIL_NOT_CONFIGURED" });

    expect(mockState.trialSignups.length).toBe(0);
    expect(mockState.systemEmailLogs.some((l) => l.template === "TRIAL_VERIFY" && l.status === "FAILED")).toBe(
      true
    );

    // Even if env explicitly sets EMAIL_FALLBACK_SMTP_HOST="localhost", strict check rejects localhost
    process.env.EMAIL_FALLBACK_SMTP_HOST = "localhost";
    const localhostEnvRoute = await resolveEmailRoute("SYSTEM_CRITICAL", null, null, {
      strictSystemConfig: true,
    });
    expect(localhostEnvRoute.misconfiguredError).toBeTruthy();
    process.env.EMAIL_FALLBACK_SMTP_HOST = "";

    // 3. Daily system email healthcheck detects misconfigured system identity & raises Super Admin bell alert ("settings")
    const healthReport = await runDailySystemEmailHealthCheck({
      strictSystemConfig: true,
      sendProbeEmail: false,
    });
    expect(healthReport.status).toBe("ERROR");
    expect(healthReport.systemIdentityOk).toBe(false);
    expect(healthReport.errorMessage).toBeTruthy();

    const bellItems = buildSuperBellAlerts({
      generatedAt: new Date().toISOString(),
      alerts: {
        systemEmailHealthError: healthReport.errorMessage,
        cronHealth: { systemEmailHealth: healthReport },
      },
    });
    expect(
      bellItems.some((item) => item.severity === "error" && item.action.kind === "tab" && item.action.tab === "settings")
    ).toBe(true);
  });

  it("E-24: Mở custom email thống nhất cho mọi gói (STANDARD/FREE dùng được); khi Super Admin tắt cờ tenant -> trả 403 FEATURE_DISABLED", async () => {
    // FREE / STANDARD with featureFlags.customEmailServerEnabled = true (default) CAN configure custom email
    mockState.tenants[0].plan = "FREE";
    await updateTenantEmailSettings(
      "t-1",
      "u-admin-1",
      {
        providerType: "SMTP",
        fromEmail: "free-tier@company.vn",
        smtpHost: "smtp.company.vn",
        smtpPort: 587,
        currentPassword: "__TEST_VERIFIED_PASSWORD__",
      },
      { requireReauth: true, dnsLookup: publicDnsLookup }
    );
    expect((await getTenantEmailSettings("t-1")).customEmailServerEnabled).toBe(true);

    // Super Admin turns off customEmailServerEnabled kill-switch for this tenant -> 403 FEATURE_DISABLED
    mockState.tenants[0].featureFlags = { customEmailServerEnabled: false };
    await expect(
      updateTenantEmailSettings(
        "t-1",
        "u-admin-1",
        {
          smtpHost: "smtp2.company.vn",
          currentPassword: "__TEST_VERIFIED_PASSWORD__",
        },
        { requireReauth: true, dnsLookup: publicDnsLookup }
      )
    ).rejects.toMatchObject({ statusCode: 403, code: "FEATURE_DISABLED" });

    // Even if an old ACTIVE row existed, resolveEmailRoute falls back to SYSTEM when flag disabled
    mockState.emailSettings.find((r) => r.tenantId === "t-1")!.customEmailStatus = "ACTIVE";
    const route = await resolveEmailRoute("EVENT", "t-1");
    expect(route.route).toBe("SYSTEM");
    expect(route.fallbackReason).toBe("CUSTOM_EMAIL_DISABLED_BY_SUPER_ADMIN");
  });

  it("Bảo mật mã hoá v1: Hỗ trợ AES-256-GCM random IV, xoay vòng APP_ENCRYPTION_KEYS_PREVIOUS và fail-closed khi payload bị sửa", () => {
    process.env.APP_ENCRYPTION_KEY = "new-active-rotation-key-2026-abcdef";
    const ctNew = encryptSecret("secret-v1-new");
    expect(ctNew.startsWith("v1:")).toBe(true);
    expect(ctNew).not.toBe(encryptSecret("secret-v1-new")); // random IV per record
    expect(decryptSecret(ctNew)).toBe("secret-v1-new");

    // Rotate key: old secret decrypts via APP_ENCRYPTION_KEYS_PREVIOUS
    process.env.APP_ENCRYPTION_KEYS_PREVIOUS = `v1:${"new-active-rotation-key-2026-abcdef"}`;
    process.env.APP_ENCRYPTION_KEY = "brand-new-key-after-rotation-xyz";
    expect(decryptSecret(ctNew)).toBe("secret-v1-new");

    // Tampered auth tag fails closed instead of silently returning corrupt bytes
    const parts = ctNew.split(":");
    parts[3] = Buffer.from("tampered-ciphertext").toString("base64");
    expect(() => decryptSecret(parts.join(":"))).toThrow();
  });

  it("Static guard: Không còn fallback cứng 'localhost' làm SMTP host mặc định trong lib/email/", () => {
    const emailServiceCode = fs.readFileSync(
      path.join(process.cwd(), "lib", "email", "service.ts"),
      "utf8"
    );
    expect(emailServiceCode).not.toMatch(/smtpHost\s*[:=]\s*[^\n]*["']localhost["']/);
    expect(emailServiceCode).not.toMatch(/EMAIL_FALLBACK_SMTP_HOST[^\n]*\|\|\s*["']localhost["']/);
  });
});
