import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Stateful in-memory DB mock for running Gói b API/service unit tests without requiring external .env.local
const mockState = vi.hoisted(() => {
  return {
    maintenanceMode: false,
    trialDays: 14,
    planPrices: [
      { plan: "STANDARD", cycle: "MONTHLY", priceVnd: 49000, isActive: true },
      { plan: "STANDARD", cycle: "YEARLY", priceVnd: 490000, isActive: true },
      { plan: "PREMIUM", cycle: "MONTHLY", priceVnd: 99000, isActive: true },
      { plan: "PREMIUM", cycle: "YEARLY", priceVnd: 990000, isActive: true },
    ],
    eventTier: {
      tier: "SINGLE",
      displayName: "Lẻ 1 sự kiện",
      priceVnd: 29000,
      guestCap: 100,
      isActive: true,
    },
    users: [] as Array<{ id: string; email: string }>,
    tenants: [] as Array<Record<string, any>>,
    events: [] as Array<Record<string, any>>,
    trialSignups: [] as Array<Record<string, any>>,
    rateLimits: new Map<string, { count: number; resetAt: string }>(),
    emailsSent: [] as Array<{ to: string; subject: string; html: string; text: string }>,
    audits: [] as Array<Record<string, any>>,
  };
});

vi.mock("@/lib/super/system-settings", () => ({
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
      maintenanceMode: mockState.maintenanceMode,
      maintenanceMessage: null,
      dataPushEnabled: true,
      lockdownEnabled: false,
      lockdownReason: null,
      lockdownUpdatedAt: null,
      lockdownUpdatedBy: null,
      trialDays: mockState.trialDays,
      planPrices: {},
      eventTierPrices: [],
      refundApprovalThreshold: 500000,
    },
    systemEmailTemplates: {},
    systemBranding: {
      primaryColor: "#0A2969",
      secondaryColor: "#00D2D3",
      fontKey: "be-vietnam-pro",
      logoUrl: null,
    },
    cronHealth: {},
  })),
  isSystemDataPushEnabled: vi.fn(async () => true),
  isWildcardSubdomainReady: vi.fn(async () => false),
}));

vi.mock("@/lib/auth/tokens", () => ({
  issueAuthToken: vi.fn(async () => ({
    id: crypto.randomUUID(),
    rawToken: "invite-raw-token-" + crypto.randomBytes(12).toString("hex"),
    expiresAt: "2026-11-20T00:00:00.000Z",
  })),
}));

vi.mock("@/lib/auth/emails", () => ({
  ensureSupabaseAuthUser: vi.fn(async () => ({ ok: true, authUserId: "sb-auth-uuid-1" })),
  sendUserInviteEmail: vi.fn(async () => ({ sent: true })),
  sendPasswordResetEmail: vi.fn(async () => ({ sent: true })),
}));

vi.mock("@/lib/audit/log", () => ({
  logAudit: vi.fn(async (entry: any) => {
    mockState.audits.push(entry);
  }),
}));

vi.mock("@/lib/email/service", () => {
  const sysCreds = {
    providerType: "MOCK",
    fromName: "Picity Events",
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
      mockState.emailsSent.push({
        to: opts.to,
        subject: opts.subject,
        html: opts.html,
        text: opts.text,
      });
      return { success: true, messageId: "mock-msg-id", provider: "MOCK", fromDomain: "picity.vn" };
    }),
  };
});

vi.mock("@/lib/db", async () => {
  const schema = await import("@/db/schema");
  const getTableRows = (table: any): any[] => {
    if (table === schema.planPrices) return mockState.planPrices;
    if (table === schema.eventTierPrices) return mockState.eventTier ? [mockState.eventTier] : [];
    if (table === schema.trialSignups) return mockState.trialSignups;
    if (table === schema.users) return mockState.users;
    if (table === schema.tenants) return mockState.tenants;
    if (table === schema.events) return mockState.events;
    if (table === schema.authRateLimits) {
      return Array.from(mockState.rateLimits.entries()).map(([key, v]) => ({
        key,
        count: v.count,
        resetAt: v.resetAt,
      }));
    }
    return [];
  };

  function matchCondition(cond: any, row: any): boolean {
    if (!cond || !Array.isArray(cond.queryChunks)) return true;
    const chunks = cond.queryChunks;
    // Nested SQL conditions (`and(...)`): recurse into sub-expressions
    if (chunks.some((c: any) => Array.isArray(c?.queryChunks))) {
      for (const c of chunks) {
        if (Array.isArray(c?.queryChunks) && !matchCondition(c, row)) {
          return false;
        }
      }
      return true;
    }
    // Extract `[columnChunk, operatorChunk, valueChunk]`
    const colChunk = chunks.find((c: any) => c && typeof c === "object" && typeof c.name === "string");
    const opChunk = chunks.find(
      (c: any) =>
        c &&
        Array.isArray(c.value) &&
        typeof c.value[0] === "string" &&
        [" = ", " >= ", " <= ", " <> "].some((op) => c.value[0].includes(op.trim()))
    );
    const valChunks = chunks.filter(
      (c: any) =>
        c !== colChunk &&
        c !== opChunk &&
        !Array.isArray(c?.value)
    );
    if (!colChunk || !opChunk || valChunks.length === 0) return true;
    const colName = colChunk.name;
    const rawValChunk = valChunks[valChunks.length - 1];
    const targetVal = rawValChunk && typeof rawValChunk === "object" && "value" in rawValChunk
      ? rawValChunk.value
      : rawValChunk;
    const opText = String(opChunk.value[0]);
    const rowVal = row[colName];
    if (opText.includes("=")) {
      if (opText.includes(">=")) return String(rowVal ?? "") >= String(targetVal ?? "");
      if (opText.includes("<=")) return String(rowVal ?? "") <= String(targetVal ?? "");
      if (opText.includes("<>")) return rowVal !== targetVal;
      return rowVal === targetVal;
    }
    return true;
  }

  function makeQueryBuilder(table: any, isCountAggregate = false) {
    let limitCount: number | null = null;
    let whereCond: any = null;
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
      then(resolve: (val: any) => void) {
        if (table === schema.planPrices) {
          resolve(mockState.planPrices.filter((r) => r.isActive));
          return;
        }
        if (table === schema.eventTierPrices) {
          resolve(mockState.eventTier ? [mockState.eventTier] : []);
          return;
        }
        let rows = getTableRows(table);
        if (whereCond) {
          rows = rows.filter((r) => matchCondition(whereCond, r));
        }
        if (isCountAggregate) {
          resolve([{ count: rows.length }]);
          return;
        }
        resolve(limitCount !== null ? rows.slice(0, limitCount) : rows);
      },
    };
    return qb;
  }

  const dbMock: any = {
    select: (fields?: any) => {
      const isCountAggregate = Boolean(
        fields && "count" in fields && Array.isArray((fields.count as any)?.queryChunks)
      );
      return {
        from(t: any) {
          return makeQueryBuilder(t, isCountAggregate);
        },
      };
    },
    insert(table: any) {
      return {
        values(val: any) {
          if (table === schema.trialSignups) {
            const id = crypto.randomUUID();
            const row = { id, ...val };
            mockState.trialSignups.push(row);
            return {
              returning: () => Promise.resolve([row]),
            };
          }
          if (table === schema.tenants) {
            const id = crypto.randomUUID();
            const row = { id, ...val };
            mockState.tenants.push(row);
            return { returning: () => Promise.resolve([row]) };
          }
          if (table === schema.users) {
            const id = crypto.randomUUID();
            const row = { id, ...val };
            mockState.users.push(row);
            return { returning: () => Promise.resolve([row]) };
          }
          if (table === schema.events) {
            const id = crypto.randomUUID();
            const row = { id, ...val };
            mockState.events.push(row);
            return { returning: () => Promise.resolve([row]) };
          }
          if (table === schema.authRateLimits) {
            return {
              onConflictDoUpdate() {
                const existing = mockState.rateLimits.get(val.key);
                const nextCount = existing ? existing.count + 1 : 1;
                const entry = { count: nextCount, resetAt: val.resetAt };
                mockState.rateLimits.set(val.key, entry);
                return {
                  returning: () => Promise.resolve([entry]),
                };
              },
            };
          }
          return {
            returning: () => Promise.resolve([{ id: crypto.randomUUID(), ...val }]),
            onConflictDoUpdate: () => Promise.resolve([]),
            then: (resolve: (v: any) => void) => resolve(undefined),
          };
        },
      };
    },
    update(table: any) {
      return {
        set(updates: any) {
          return {
            where() {
              if (table === schema.trialSignups && mockState.trialSignups[0]) {
                Object.assign(mockState.trialSignups[mockState.trialSignups.length - 1], updates);
              }
              return Promise.resolve([]);
            },
          };
        },
      };
    },
    delete(table: any) {
      return {
        where() {
          if (table === schema.trialSignups) {
            mockState.trialSignups.pop();
          }
          return Promise.resolve([]);
        },
      };
    },
    async transaction(fn: (tx: any) => Promise<any>) {
      return fn(dbMock);
    },
  };

  return { db: dbMock };
});

import { resetBillingClock, setBillingClock } from "@/lib/billing/clock";
import {
  RESERVED_EVENT_SLUGS,
  extractSubdomainSlug,
  isReservedEventSlug,
  isSalesHost,
} from "@/lib/saas/config";
import { createAdminEvent, updateAdminEvent } from "@/lib/admin/events";
import { normalizeTrialEmail, normalizeTrialPhone } from "@/lib/billing/trial";
import {
  sanitizeGa4Params,
  setTrackingFetchForTests,
  trackServerEvent,
} from "@/lib/billing/tracking";
import { GET as getPricingApi } from "@/app/api/public/pricing/route";
import { POST as postTrialSignupApi } from "@/app/api/public/trial-signup/route";
import { GET as getTrialVerifyApi } from "@/app/api/public/trial-verify/route";

const ORIG_ENV = {
  BILLING_ENABLED: process.env.BILLING_ENABLED,
  SAAS_ENABLED: process.env.SAAS_ENABLED,
  SAAS_ROOT_DOMAIN: process.env.SAAS_ROOT_DOMAIN,
  SALES_DOMAIN: process.env.SALES_DOMAIN,
  SALES_CONTACT_EMAIL: process.env.SALES_CONTACT_EMAIL,
  SALES_CONTACT_PHONE: process.env.SALES_CONTACT_PHONE,
  NEXT_PUBLIC_GA4_MEASUREMENT_ID: process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID,
  GA4_API_SECRET: process.env.GA4_API_SECRET,
};

beforeEach(() => {
  mockState.maintenanceMode = false;
  mockState.trialDays = 14;
  mockState.planPrices = [
    { plan: "STANDARD", cycle: "MONTHLY", priceVnd: 49000, isActive: true },
    { plan: "STANDARD", cycle: "YEARLY", priceVnd: 490000, isActive: true },
    { plan: "PREMIUM", cycle: "MONTHLY", priceVnd: 99000, isActive: true },
    { plan: "PREMIUM", cycle: "YEARLY", priceVnd: 990000, isActive: true },
  ];
  mockState.eventTier = {
    tier: "SINGLE",
    displayName: "Lẻ 1 sự kiện",
    priceVnd: 29000,
    guestCap: 100,
    isActive: true,
  };
  mockState.users = [];
  mockState.tenants = [];
  mockState.events = [];
  mockState.trialSignups = [];
  mockState.rateLimits.clear();
  mockState.emailsSent = [];
  mockState.audits = [];
  setBillingClock(() => new Date("2026-11-18T12:00:00.000Z"));
});

afterEach(() => {
  resetBillingClock();
  setTrackingFetchForTests(null);
  Object.entries(ORIG_ENV).forEach(([k, v]) => {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  });
});

describe("Gói b — Trang bán, đăng ký thử, slug cấm, tracking (P2-01..04, P2-21, P2-28, P2-54)", () => {
  it("P2-01 + P2-17: B2-01 returns 404 when BILLING_ENABLED=false and live DB catalog without plan codes when enabled", async () => {
    delete process.env.BILLING_ENABLED;
    const offRes = await getPricingApi();
    expect(offRes.status).toBe(404);

    process.env.BILLING_ENABLED = "true";
    process.env.SALES_CONTACT_EMAIL = "sales@picity.vn";
    process.env.SALES_CONTACT_PHONE = "0900000000";
    mockState.trialDays = 7; // Super Admin updated trialDays

    const onRes = await getPricingApi();
    expect(onRes.status).toBe(200);
    const json = await onRes.json();
    const rawStr = JSON.stringify(json);

    // No system plan codes leaked to buyer API
    expect(rawStr).not.toMatch(/\b(STANDARD|PREMIUM|CUSTOM|INTERNAL)\b/);
    expect(json.trialDays).toBe(7);
    expect(json.plans).toHaveLength(2);
    expect(json.plans[0]).toMatchObject({
      name: "Cơ bản",
      monthlyVnd: 49000,
      yearlyVnd: 490000,
      yearlySavingsVnd: 49000 * 12 - 490000,
      perEventVnd: Math.round(49000 / 5),
      maxOpenEvents: 5,
      maxRegsPerEvent: 500,
      maxAccounts: 10,
      maxCustomDomains: 0,
    });
    expect(json.plans[1]).toMatchObject({
      name: "Nâng cao",
      monthlyVnd: 99000,
      yearlyVnd: 990000,
      popular: true,
      maxOpenEvents: 20,
      maxRegsPerEvent: 5000,
    });
    // EventTier is a single object (not array)
    expect(Array.isArray(json.eventTier)).toBe(false);
    expect(json.eventTier).toEqual({
      tier: "SINGLE",
      displayName: "Lẻ 1 sự kiện",
      priceVnd: 29000,
      guestCap: 100,
    });
    expect(json.enterprise).toEqual({
      name: "Doanh nghiệp",
      contactEmail: "sales@picity.vn",
      contactPhone: "0900000000",
    });
  });

  it("P2-54 (email/phone normalization): canonicalizes +alias, Gmail dots, googlemail.com, and +84 phones", () => {
    expect(normalizeTrialEmail("Ten.Nguyen+abc@gmail.com")).toEqual({
      valid: true,
      email: "ten.nguyen+abc@gmail.com",
      normalizedEmail: "tennguyen@gmail.com",
    });
    expect(normalizeTrialEmail("t.e.n.n.g.u.y.e.n@googlemail.com").normalizedEmail).toBe(
      "tennguyen@gmail.com"
    );
    expect(normalizeTrialEmail("sales+promo@picity.vn").normalizedEmail).toBe(
      "sales@picity.vn"
    );
    expect(normalizeTrialPhone("+84 912.345.678")).toEqual({
      valid: true,
      normalized: "0912345678",
    });
  });

  it("P2-02 + P2-03 + P2-04: B2-02 validates consent/fields, hides duplicate email, sends direct email, rate limits; B2-03 creates TRIAL tenant + DRAFT event", async () => {
    process.env.BILLING_ENABLED = "true";

    // Unchecked consent -> 422
    const unconsentedReq = new NextRequest("https://www.checkin.picity.vn/api/public/trial-signup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "1.2.3.4" },
      body: JSON.stringify({
        companyName: "Công ty A",
        contactName: "Nguyễn Văn A",
        phone: "0912345678",
        email: "a@cty.vn",
        consentAccepted: false,
      }),
    });
    const unconsentedRes = await postTrialSignupApi(unconsentedReq);
    expect(unconsentedRes.status).toBe(422);

    // Valid signup -> 200 generic message, creates PENDING signup, 0 tenants, direct email sent
    const validReq = new NextRequest("https://www.checkin.picity.vn/api/public/trial-signup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "1.2.3.4" },
      body: JSON.stringify({
        companyName: "Công ty BĐS Minh Phát",
        contactName: "Trần Minh Anh",
        phone: "+84912345678",
        email: "anh.tran+test@gmail.com",
        consentAccepted: true,
        utmSource: "google",
        utmMedium: "cpc",
        utmCampaign: "launch",
      }),
    });
    const validRes = await postTrialSignupApi(validReq);
    expect(validRes.status).toBe(200);
    const validJson = await validRes.json();
    expect(validJson.message).toBe(
      "Nếu email hợp lệ, bạn sẽ nhận được email xác thực trong vài phút."
    );
    expect(mockState.tenants).toHaveLength(0);
    expect(mockState.trialSignups).toHaveLength(1);
    expect(mockState.emailsSent).toHaveLength(1);

    // Extract raw token from direct verification email link
    const match = mockState.emailsSent[0].text.match(/token=([A-Za-z0-9\-_]+)/);
    expect(match).toBeTruthy();
    const rawVerifyToken = decodeURIComponent(match![1]);
    // Verify raw token is NOT stored in DB (stored as sha256 hash)
    expect(mockState.trialSignups[0].tokenHash).not.toBe(rawVerifyToken);
    expect(mockState.trialSignups[0].ipHash).not.toBe("1.2.3.4");

    // Wrong token -> 400 generic error (never reveals reason)
    const badVerifyReq = new NextRequest(
      "https://www.checkin.picity.vn/api/public/trial-verify?token=invalid-token-1234567890&format=json",
      { headers: { "x-forwarded-for": "9.9.9.9" } }
    );
    const badVerifyRes = await getTrialVerifyApi(badVerifyReq);
    expect(badVerifyRes.status).toBe(400);

    // Expired token -> 400 generic error
    setBillingClock(() => new Date("2026-11-19T13:00:00.000Z")); // +25h
    const expiredVerifyReq = new NextRequest(
      `https://www.checkin.picity.vn/api/public/trial-verify?token=${encodeURIComponent(
        rawVerifyToken
      )}&format=json`,
      { headers: { "x-forwarded-for": "9.9.9.9" } }
    );
    // Reset signup status manually only if needed; test clock expiry directly first:
    const expiredVerifyRes = await getTrialVerifyApi(expiredVerifyReq);
    expect(expiredVerifyRes.status).toBe(400);

    // Re-run verification before expiry on fresh PENDING signup
    setBillingClock(() => new Date("2026-11-18T12:05:00.000Z"));
    const freshToken = "fresh-raw-token-" + crypto.randomBytes(16).toString("hex");
    mockState.trialSignups[0].status = "PENDING";
    mockState.trialSignups[0].tokenHash = crypto
      .createHash("sha256")
      .update(freshToken, "utf8")
      .digest("hex");
    mockState.trialSignups[0].tokenExpiresAt = "2026-11-19T12:00:00.000Z";
    mockState.trialSignups[0].verifiedAt = null;
    mockState.trialSignups[0].tenantId = null;

    const okVerifyReq = new NextRequest(
      `https://www.checkin.picity.vn/api/public/trial-verify?token=${encodeURIComponent(
        freshToken
      )}&format=json`,
      { headers: { "x-forwarded-for": "8.8.8.8" } }
    );
    const okVerifyRes = await getTrialVerifyApi(okVerifyReq);
    expect(okVerifyRes.status).toBe(200);
    const okVerifyJson = await okVerifyRes.json();
    expect(okVerifyJson.tenantId).toBeTruthy();
    expect(okVerifyJson.setPasswordPath).toContain("/reset-password?token=");
    expect(okVerifyJson.setPasswordPath).toContain("trial=1");
    expect(mockState.tenants).toHaveLength(1);
    expect(mockState.tenants[0].registrationSource).toBe("TRIAL");
    expect(mockState.tenants[0].plan).toBe("STANDARD");
    // Plan expiry uses current trialDays (14 days from 2026-11-18T12:05:00Z -> 2026-12-02T12:05:00Z)
    expect(okVerifyJson.planExpiresAt).toBe("2026-12-02T12:05:00.000Z");
    // Sample DRAFT event created without taking OPEN quota
    expect(mockState.events).toHaveLength(1);
    expect(mockState.events[0].status).toBe("DRAFT");

    // P2-03: Duplicate email variant returns exact same neutral 200 without creating second tenant
    const dupReq = new NextRequest("https://www.checkin.picity.vn/api/public/trial-signup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "2.2.2.2" },
      body: JSON.stringify({
        companyName: "Công ty Khác",
        contactName: "Người Khác",
        phone: "0988888888",
        email: "a.nh.tran+dup@gmail.com",
        consentAccepted: true,
      }),
    });
    const dupRes = await postTrialSignupApi(dupReq);
    expect(dupRes.status).toBe(200);
    expect((await dupRes.json()).message).toBe(
      "Nếu email hợp lệ, bạn sẽ nhận được email xác thực trong vài phút."
    );
    expect(mockState.tenants).toHaveLength(1);
  });

  it("§12 Rate limits: >5 signups/hr/IP returns uniform 429; 10 bad verify attempts/hr/IP locks temporarily", async () => {
    process.env.BILLING_ENABLED = "true";

    for (let i = 1; i <= 5; i++) {
      const r = await postTrialSignupApi(
        new NextRequest("https://www.checkin.picity.vn/api/public/trial-signup", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "7.7.7.7" },
          body: JSON.stringify({
            companyName: `Công ty RL ${i}`,
            contactName: `Người ${i}`,
            phone: `091234567${i}`,
            email: `rl${i}@cty.vn`,
            consentAccepted: true,
          }),
        })
      );
      expect(r.status).toBe(200);
    }

    const sixth = await postTrialSignupApi(
      new NextRequest("https://www.checkin.picity.vn/api/public/trial-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "7.7.7.7" },
        body: JSON.stringify({
          companyName: "Công ty RL 6",
          contactName: "Người 6",
          phone: "0912345676",
          email: "rl6@cty.vn",
          consentAccepted: true,
        }),
      })
    );
    expect(sixth.status).toBe(429);
    expect((await sixth.json()).error.message).toBe(
      "Bạn đã gửi quá nhiều lần, vui lòng thử lại sau."
    );

    // 10 wrong tokens from same IP -> 11th returns 429 temporary lock
    for (let i = 1; i <= 10; i++) {
      const bad = await getTrialVerifyApi(
        new NextRequest(
          `https://www.checkin.picity.vn/api/public/trial-verify?token=bad-attempt-${i}-0000000000&format=json`,
          { headers: { "x-forwarded-for": "6.6.6.6" } }
        )
      );
      expect(bad.status).toBe(400);
    }
    const locked = await getTrialVerifyApi(
      new NextRequest(
        "https://www.checkin.picity.vn/api/public/trial-verify?token=bad-attempt-11-000000000&format=json",
        { headers: { "x-forwarded-for": "6.6.6.6" } }
      )
    );
    expect(locked.status).toBe(429);
  });

  it("P2-01 + P2-27 + P2-28 (SSR render): SalesLanding reflects custom trialDays & DB prices dynamically and does not load gtag before consent", async () => {
    const React = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { SalesLanding } = await import("@/components/billing/sales-landing");
    const { CookieConsentGtag } = await import("@/components/billing/cookie-consent-gtag");

    const customPricing = {
      plans: [
        {
          name: "Cơ bản",
          monthlyVnd: 55000,
          yearlyVnd: 550000,
          yearlySavingsVnd: 110000,
          perEventVnd: 11000,
          maxOpenEvents: 5,
          maxRegsPerEvent: 500,
          maxAccounts: 10,
          maxCustomDomains: 0,
          popular: false,
          hideBranding: true,
          features: { customDomain: false, dataPush: false, websiteForm: false },
        },
        {
          name: "Nâng cao",
          monthlyVnd: 119000,
          yearlyVnd: 1190000,
          yearlySavingsVnd: 238000,
          perEventVnd: 5950,
          maxOpenEvents: 20,
          maxRegsPerEvent: 5000,
          maxAccounts: 50,
          maxCustomDomains: 2,
          popular: true,
          hideBranding: true,
          features: { customDomain: true, dataPush: true, websiteForm: true },
        },
      ],
      trialDays: 10,
      trial: { name: "Dùng thử", maxOpenEvents: 1, maxRegsPerEvent: 30, maxAccounts: 3, maxCustomDomains: 1 },
      free: { name: "Miễn phí", maxOpenEvents: 1, maxRegsPerEvent: 30, maxAccounts: 3, maxCustomDomains: 0 },
      enterprise: { name: "Doanh nghiệp", contactEmail: null, contactPhone: null },
      eventTier: { tier: "SINGLE" as const, displayName: "Lẻ 1 sự kiện", priceVnd: 25000, guestCap: 100 },
    };

    const html = renderToStaticMarkup(
      React.createElement(
        React.Fragment,
        null,
        React.createElement(SalesLanding, { pricing: customPricing, hasDemoVideo: false }),
        React.createElement(CookieConsentGtag, { gaMeasurementId: "G-TEST999" })
      )
    );

    expect(html).toContain("Dùng thử miễn phí 10 ngày");
    expect(html).not.toContain("14 ngày");
    expect(html).toContain("55.000đ");
    expect(html).toContain("119.000đ");
    expect(html).toContain("25.000đ");
    expect(html).toContain("/images/screenshots/landing-form.png");
    expect(html).toContain("/images/screenshots/welcome-screen.png");
    // Cookie consent blocks pre-consent gtag script injection
    expect(html).not.toContain("googletagmanager.com/gtag/js");
  });

  it("Maintenance mode blocks trial form/API (503) while pricing API stays open", async () => {
    process.env.BILLING_ENABLED = "true";
    mockState.maintenanceMode = true;

    const pricingRes = await getPricingApi();
    expect(pricingRes.status).toBe(200);

    const signupReq = new NextRequest("https://www.checkin.picity.vn/api/public/trial-signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companyName: "Công ty Bảo Trì",
        contactName: "Test",
        phone: "0912345678",
        email: "baotri@cty.vn",
        consentAccepted: true,
      }),
    });
    const signupRes = await postTrialSignupApi(signupReq);
    expect(signupRes.status).toBe(503);
  });

  it("P2-21: reserves core slugs consistently across creation, update, subdomain routing, and keeps sales off wildcard root", async () => {
    process.env.SAAS_ENABLED = "true";
    process.env.SAAS_ROOT_DOMAIN = "checkin.picity.vn";
    process.env.SALES_DOMAIN = "www.checkin.picity.vn";

    // Sales domain never resolves to bare wildcard root
    expect(isSalesHost("www.checkin.picity.vn")).toBe(true);
    expect(isSalesHost("checkin.picity.vn")).toBe(false);

    // Every reserved slug is rejected in subdomain extraction
    for (const slug of [
      "pricing",
      "admin",
      "www",
      "api",
      "super",
      "login",
      "billing",
      "trial",
      "checkout",
      "webhook",
      "static",
      "_next",
      "favicon.ico",
    ]) {
      expect(RESERVED_EVENT_SLUGS).toContain(slug);
      expect(isReservedEventSlug(slug)).toBe(true);
      expect(extractSubdomainSlug(`${slug}.checkin.picity.vn`)).toBeNull();
    }

    // createAdminEvent + updateAdminEvent reject reserved slugs with 422 SLUG_RESERVED + suggestion
    await expect(
      createAdminEvent("t-1", "u-1", {
        name: "My Event",
        slug: "pricing",
        startsAt: "2026-12-01T09:00:00.000Z",
        endsAt: "2026-12-01T12:00:00.000Z",
        location: "HCM",
      })
    ).rejects.toMatchObject({ statusCode: 422, code: "SLUG_RESERVED" });

    // updateAdminEvent path
    mockState.events.push({
      id: "ev-1",
      tenantId: "t-1",
      name: "Normal",
      slug: "normal-ev",
      status: "DRAFT",
      ticketPrefix: "PCT",
      invitationConfig: {},
      startsAt: "2026-12-01T09:00:00.000Z",
      endsAt: "2026-12-01T12:00:00.000Z",
    });
    await expect(
      updateAdminEvent("t-1", "u-1", "ev-1", { slug: "admin" })
    ).rejects.toMatchObject({ statusCode: 422, code: "SLUG_RESERVED" });
  });

  it("P2-28 (tracking): server-side GA4 is no-op without env, strips all PII, and never blocks errors", async () => {
    delete process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID;
    delete process.env.GA4_API_SECRET;
    expect(
      await trackServerEvent({ name: "trial_signup", clientId: "uuid-1" })
    ).toEqual({ sent: false });

    // Scrubs PII strictly
    expect(
      sanitizeGa4Params({
        email: "secret@cty.vn",
        phone: "0912345678",
        companyName: "Secret Corp",
        utm_source: "google",
        utm_campaign: "launch",
      })
    ).toEqual({ utm_source: "google", utm_campaign: "launch" });

    process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID = "G-TEST1234";
    process.env.GA4_API_SECRET = "sec-test";
    const capturedBodies: string[] = [];
    setTrackingFetchForTests((async (_url: any, init: any) => {
      capturedBodies.push(String(init?.body || ""));
      return new Response(null, { status: 204 });
    }) as typeof fetch);

    const res = await trackServerEvent({
      name: "trial_verified",
      clientId: "tenant-uuid-99",
      params: { email: "leak@cty.vn", utm_source: "fb" },
    });
    expect(res).toEqual({ sent: true });
    expect(capturedBodies).toHaveLength(1);
    expect(capturedBodies[0]).not.toContain("leak@cty.vn");
    expect(capturedBodies[0]).toContain("trial_verified");
  });

  it("UI + Static scans (§5.4, §5.5, §13.2): 8 landing blocks, 5 real screenshots exist, no hardcoded VND/trialDays/PII/banned terms/Zalo", () => {
    const landingSrc = fs.readFileSync(
      path.join(process.cwd(), "components", "billing", "sales-landing.tsx"),
      "utf8"
    );
    const trialFormSrc = fs.readFileSync(
      path.join(process.cwd(), "components", "billing", "trial-signup-form.tsx"),
      "utf8"
    );
    const pricingLibSrc = fs.readFileSync(
      path.join(process.cwd(), "lib", "billing", "pricing.ts"),
      "utf8"
    );
    const cookieSrc = fs.readFileSync(
      path.join(process.cwd(), "components", "billing", "cookie-consent-gtag.tsx"),
      "utf8"
    );
    const adminOverviewSrc = fs.readFileSync(
      path.join(process.cwd(), "app", "admin", "page.tsx"),
      "utf8"
    );

    // No hardcoded VND figures or hardcoded "14 ngày" in UI/pricing reader
    expect(landingSrc).not.toMatch(/\b(49\.?000|490\.?000|99\.?000|990\.?000|29\.?000)\b/);
    expect(landingSrc).not.toContain("14 ngày");
    expect(trialFormSrc).not.toContain("14 ngày");

    // Required lines from §5.2
    expect(landingSrc).toContain("Không phí khởi tạo. Không tự động trừ tiền.");
    expect(landingSrc).toContain("không cần thẻ");
    expect(landingSrc).toContain("Chỉ cần 1 sự kiện?");

    // Trial form has NO password input and starts consent unchecked
    expect(trialFormSrc).not.toMatch(/type=["']password["']/);
    expect(trialFormSrc).toContain("useState(false)");

    // No banned words or Zalo in buyer-facing surfaces
    for (const src of [landingSrc, trialFormSrc]) {
      expect(src.toLowerCase()).not.toMatch(/\b(zalo|zns|zca|lcd|webhook|embed)\b/);
      expect(src).not.toContain("duyệt khung giờ");
      expect(src).not.toMatch(/\b(STANDARD|PREMIUM|CUSTOM|INTERNAL)\b/);
    }
    expect(pricingLibSrc).not.toContain("embedForm");

    // 5 real screenshots exist on disk
    for (const file of [
      "landing-form.png",
      "admin-wizard.png",
      "ticket-qr.png",
      "reception-checkin.png",
      "welcome-screen.png",
    ]) {
      expect(
        fs.existsSync(path.join(process.cwd(), "public", "images", "screenshots", file))
      ).toBe(true);
    }

    // gtag only in sales cookie consent component, NEVER in /admin
    expect(cookieSrc).toContain("googletagmanager.com/gtag/js");
    expect(adminOverviewSrc).not.toContain("gtag");

    // Billing files follow clock rule (no direct Date.now/new Date outside clock.ts)
    const billingDir = path.join(process.cwd(), "lib", "billing");
    for (const f of fs.readdirSync(billingDir).filter((n) => n.endsWith(".ts"))) {
      if (f === "clock.ts") continue;
      const content = fs.readFileSync(path.join(billingDir, f), "utf8");
      expect(content).not.toMatch(/\bDate\.now\s*\(/);
      expect(content).not.toMatch(/\bnew\s+Date\s*\(/);
    }

    // Migration 0021 idempotent checks
    const m21 = fs.readFileSync(
      path.join(process.cwd(), "supabase", "migrations", "0021_billing_trial_signups.sql"),
      "utf8"
    );
    expect(m21).toContain("CREATE TABLE IF NOT EXISTS public.trial_signups");
    expect(m21).toContain("CREATE TABLE IF NOT EXISTS public.event_tier_prices");
    expect(m21).toContain("trialDays");
    expect(m21).toContain("ON CONFLICT (tier) DO NOTHING");
  });
});
