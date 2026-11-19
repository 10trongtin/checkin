import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { PDFDocument } from "pdf-lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Stateful in-memory DB mock supporting Drizzle query builders, row locking, and TX rollback
const mockState = vi.hoisted(() => {
  return {
    planPrices: [
      { id: "pp-1", plan: "STANDARD", cycle: "MONTHLY", priceVnd: 49000, isActive: true },
      { id: "pp-2", plan: "STANDARD", cycle: "YEARLY", priceVnd: 490000, isActive: true },
      { id: "pp-3", plan: "PREMIUM", cycle: "MONTHLY", priceVnd: 99000, isActive: true },
      { id: "pp-4", plan: "PREMIUM", cycle: "YEARLY", priceVnd: 990000, isActive: true },
    ] as Array<Record<string, any>>,
    eventTierPrices: [
      {
        id: "etp-1",
        tier: "SINGLE",
        displayName: "Lẻ 1 sự kiện",
        priceVnd: 29000,
        guestCap: 100,
        isActive: true,
      },
    ] as Array<Record<string, any>>,
    tenants: [] as Array<Record<string, any>>,
    users: [] as Array<Record<string, any>>,
    events: [] as Array<Record<string, any>>,
    promoCodes: [] as Array<Record<string, any>>,
    orderCounters: [] as Array<Record<string, any>>,
    orders: [] as Array<Record<string, any>>,
    payments: [] as Array<Record<string, any>>,
    paymentWebhookEvents: [] as Array<Record<string, any>>,
    promoRedemptions: [] as Array<Record<string, any>>,
    subscriptions: [] as Array<Record<string, any>>,
    unmatchedPayments: [] as Array<Record<string, any>>,
    systemEmailLogs: [] as Array<Record<string, any>>,
    jobs: [] as Array<Record<string, any>>,
    audits: [] as Array<Record<string, any>>,
    txQueue: Promise.resolve() as Promise<unknown>,
  };
});

vi.mock("@/lib/super/system-settings", () => ({
  isSystemLockdownEnabled: vi.fn(async () => false),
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
      dataPushEnabled: true,
      lockdownEnabled: false,
      lockdownReason: null,
      lockdownUpdatedAt: null,
      lockdownUpdatedBy: null,
      trialDays: 14,
      planPrices: {},
      eventTierPrices: [],
      refundApprovalThreshold: 500000,
      sellerInfo: {
        legalName: "Công ty Cổ phần Dịch vụ Số Picity",
        taxCode: "0312345678",
        address: "Quận 12, TP. Hồ Chí Minh",
        contactEmail: "billing@picity.vn",
        contactPhone: "19000000",
      },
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
    sendEmailWithProvider: vi.fn(async () => ({
      success: true,
      messageId: "mock-msg-id",
      provider: "MOCK",
      fromDomain: "picity.vn",
    })),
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

vi.mock("@/lib/db", async () => {
  const schema = await import("@/db/schema");

  const tableArrays = () => [
    ["planPrices", schema.planPrices],
    ["eventTierPrices", schema.eventTierPrices],
    ["tenants", schema.tenants],
    ["users", schema.users],
    ["events", schema.events],
    ["promoCodes", schema.promoCodes],
    ["orderCounters", schema.orderCounters],
    ["orders", schema.orders],
    ["payments", schema.payments],
    ["paymentWebhookEvents", schema.paymentWebhookEvents],
    ["promoRedemptions", schema.promoRedemptions],
    ["subscriptions", schema.subscriptions],
    ["unmatchedPayments", schema.unmatchedPayments],
    ["systemEmailLogs", schema.systemEmailLogs],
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

    // Compound condition (`and(...)` wraps child SQL nodes or flattens ` and ` operators)
    const hasChildSql = chunks.some((c) => c && Array.isArray(c?.queryChunks));
    if (hasChildSql) {
      // Check if it's an `or(` group
      const isOr = chunks.some(
        (c) => Array.isArray(c?.value) && String(c.value[0]).toLowerCase().includes(" or ")
      );
      const children = chunks.filter((c) => c && Array.isArray(c?.queryChunks));
      if (isOr) {
        return children.some((c) => matchCondition(c, row));
      }
      return children.every((c) => matchCondition(c, row));
    }

    const colChunk = chunks.find((c) => c && typeof c === "object" && typeof c.name === "string");
    if (!colChunk) return true;
    const colName = colChunk.name;
    const rowVal = row[colName];

    const stringChunks = chunks
      .filter((c) => c && Array.isArray(c.value))
      .map((c) => String(c.value[0] || ""))
      .join(" ");

    if (/\bis\s+null\b/i.test(stringChunks)) {
      return rowVal === null || rowVal === undefined;
    }
    if (/\bis\s+not\s+null\b/i.test(stringChunks)) {
      return rowVal !== null && rowVal !== undefined;
    }

    const rawVals = chunks
      .filter((c) => c !== colChunk && !Array.isArray(c?.value))
      .map(resolveValueChunk);

    if (/\bin\b/i.test(stringChunks)) {
      const flat = rawVals.flatMap((v) =>
        Array.isArray(v) ? v.map(resolveValueChunk) : [v]
      );
      return flat.includes(rowVal);
    }

    const target = rawVals[rawVals.length - 1];
    if (stringChunks.includes("<>") || stringChunks.includes("!=")) return rowVal !== target;
    if (stringChunks.includes(">=")) {
      if (rowVal === null || rowVal === undefined) return false;
      return String(rowVal) >= String(target ?? "");
    }
    if (stringChunks.includes("<=")) {
      if (rowVal === null || rowVal === undefined) return false;
      return String(rowVal) <= String(target ?? "");
    }
    if (stringChunks.includes(">")) {
      if (rowVal === null || rowVal === undefined) return false;
      return String(rowVal) > String(target ?? "");
    }
    if (stringChunks.includes("<")) {
      if (rowVal === null || rowVal === undefined) return false;
      return String(rowVal) < String(target ?? "");
    }
    if (stringChunks.includes("=")) return rowVal === target;
    return true;
  }

  function applyFieldProjection(
    row: Record<string, any>,
    selection?: Record<string, any>
  ): Record<string, any> {
    if (!selection) return { ...row };
    const out: Record<string, any> = {};
    for (const [alias, col] of Object.entries(selection)) {
      const colName = col?.name || alias;
      out[alias] = row[colName];
    }
    return out;
  }

  function checkUniqueOnInsert(table: any, row: Record<string, any>): void {
    const rows = getRows(table);
    if (table === schema.orderCounters) {
      if (rows.some((r) => r.date === row.date)) {
        const err: any = new Error("duplicate key order_counters");
        err.code = "23505";
        throw err;
      }
    }
    if (table === schema.orders) {
      if (
        rows.some(
          (r) =>
            r.payosOrderCode === row.payosOrderCode || r.orderDisplayCode === row.orderDisplayCode
        )
      ) {
        const err: any = new Error("duplicate key orders");
        err.code = "23505";
        throw err;
      }
    }
    if (table === schema.payments && row.bankRef != null) {
      if (
        rows.some(
          (r) => r.orderId === row.orderId && r.bankRef === row.bankRef && r.kind === row.kind
        )
      ) {
        const err: any = new Error("duplicate key payments_order_bank_ref_kind_key");
        err.code = "23505";
        throw err;
      }
    }
    if (table === schema.paymentWebhookEvents) {
      if (rows.some((r) => r.payosRef === row.payosRef)) {
        const err: any = new Error("duplicate key payment_webhook_events.payosRef");
        err.code = "23505";
        throw err;
      }
    }
    if (table === schema.promoRedemptions) {
      if (rows.some((r) => r.orderId === row.orderId)) {
        const err: any = new Error("duplicate key promo_redemptions.orderId");
        err.code = "23505";
        throw err;
      }
    }
    if (table === schema.subscriptions) {
      if (rows.some((r) => r.orderId === row.orderId)) {
        const err: any = new Error("duplicate key subscriptions.orderId");
        err.code = "23505";
        throw err;
      }
    }
    if (table === schema.systemEmailLogs) {
      if (rows.some((r) => r.idempotencyKey === row.idempotencyKey)) {
        const err: any = new Error("duplicate key system_email_logs.idempotencyKey");
        err.code = "23505";
        throw err;
      }
    }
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
            try {
              const allRows = getRows(table);
              let matched = whereCond ? allRows.filter((r) => matchCondition(whereCond, r)) : [...allRows];
              if (limitCount !== null) matched = matched.slice(0, limitCount);
              resolve(matched.map((r) => applyFieldProjection(r, selection)));
            } catch (err) {
              if (reject) reject(err);
              else throw err;
            }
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
                const row: Record<string, any> = {
                  ...(table !== schema.orderCounters && !raw.id ? { id: crypto.randomUUID() } : {}),
                  ...raw,
                };
                if (table === schema.orders) {
                  if (row.paidAmount === undefined) row.paidAmount = 0;
                  if (row.discountAmountVnd === undefined) row.discountAmountVnd = 0;
                  if (row.upgradeCreditVnd === undefined) row.upgradeCreditVnd = 0;
                  if (row.conversionSent === undefined) row.conversionSent = false;
                  if (row.metadata === undefined) row.metadata = {};
                }
                if (table === schema.unmatchedPayments && row.status === undefined) {
                  row.status = "UNRESOLVED";
                }
                if (table === schema.subscriptions && row.status === undefined) {
                  row.status = "ACTIVE";
                }

                try {
                  checkUniqueOnInsert(table, row);
                  rows.push(row);
                  inserted.push({ ...row });
                } catch (err: any) {
                  if (err?.code === "23505" && conflictMode === "nothing") {
                    continue;
                  }
                  if (err?.code === "23505" && conflictMode === "update" && conflictSet) {
                    if (table === schema.systemEmailLogs) {
                      const target = rows.find((r) => r.idempotencyKey === row.idempotencyKey);
                      if (target) {
                        Object.assign(target, conflictSet);
                        inserted.push({ ...target });
                      }
                      continue;
                    }
                  }
                  throw err;
                }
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
        // Serialize TX calls sequentially just like PostgreSQL row locks & snapshot on rollback
        const run = mockState.txQueue.then(async () => {
          const snapshot = JSON.stringify({
            tenants: mockState.tenants,
            events: mockState.events,
            promoCodes: mockState.promoCodes,
            orderCounters: mockState.orderCounters,
            orders: mockState.orders,
            payments: mockState.payments,
            paymentWebhookEvents: mockState.paymentWebhookEvents,
            promoRedemptions: mockState.promoRedemptions,
            subscriptions: mockState.subscriptions,
            unmatchedPayments: mockState.unmatchedPayments,
            systemEmailLogs: mockState.systemEmailLogs,
          });
          try {
            return await fn(exec);
          } catch (err) {
            const parsed = JSON.parse(snapshot);
            for (const [k, val] of Object.entries(parsed)) {
              (mockState as any)[k] = val;
            }
            throw err;
          }
        });
        mockState.txQueue = run.catch(() => {});
        return run;
      },
    };
    return exec;
  }

  return { db: makeExecutor() };
});

import { resetBillingClock, setBillingClock } from "@/lib/billing/clock";
import {
  buildPayosDescription,
  generatePayosOrderCode,
  PAYOS_MIN_AMOUNT_VND,
  setPayosAdapterForTests,
  signPayosWebhookData,
  type PayosPaymentLinkInfo,
} from "@/lib/billing/payos";
import { setSystemEmailAdapterForTests } from "@/lib/billing/system-email";
import { setTrackingFetchForTests } from "@/lib/billing/tracking";
import { renderOrderReceiptPdfBuffer } from "@/lib/billing/receipt";
import { handlePayosWebhook } from "@/lib/billing/orders";
import { POST as postOrderRoute } from "@/app/api/billing/orders/route";
import { GET as getOrderRoute } from "@/app/api/billing/orders/[id]/route";
import { POST as postPromoValidateRoute } from "@/app/api/billing/promo-validate/route";
import { POST as postPayosWebhookRoute } from "@/app/api/webhooks/payos/route";
import {
  formatCountdownMmSs,
  ORDER_EXPIRED_NOTICE,
} from "@/components/billing/checkout-view";

const TENANT_A_ID = "11111111-1111-4111-8111-111111111111";
const TENANT_B_ID = "22222222-2222-4222-8222-222222222222";
const ADMIN_A_ID = "aaaa1111-1111-4111-8111-111111111111";
const ADMIN_B_ID = "bbbb2222-2222-4222-8222-222222222222";
const RECEPT_A_ID = "cccc3333-3333-4333-8333-333333333333";
const EVENT_FUTURE_ID = "eeee1111-1111-4111-8111-111111111111";
const EVENT_PAST_ID = "eeee2222-2222-4222-8222-222222222222";
const TEST_CHECKSUM_KEY = "test-payos-checksum-key-32-chars-min";

function authedRequest(
  url: string,
  opts: {
    method?: string;
    body?: unknown;
    userId?: string;
    tenantId?: string;
  } = {}
): NextRequest {
  return new NextRequest(url, {
    method: opts.method || "POST",
    headers: {
      "Content-Type": "application/json",
      "x-user-id": opts.userId || ADMIN_A_ID,
      "x-tenant-id": opts.tenantId || TENANT_A_ID,
    },
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
  });
}

function makeSignedWebhook(params: {
  orderCode: number;
  amount: number;
  reference: string;
  transactionDateTime?: string;
  checksumKey?: string;
}) {
  const data = {
    orderCode: params.orderCode,
    amount: params.amount,
    description: "611180001",
    accountNumber: "0123456789",
    reference: params.reference,
    transactionDateTime: params.transactionDateTime || "2026-11-18T10:05:00.000Z",
    currency: "VND",
    paymentLinkId: "plink-test-1",
    code: "00",
    desc: "success",
  };
  return {
    code: "00",
    desc: "success",
    success: true,
    data,
    signature: signPayosWebhookData(data, params.checksumKey || TEST_CHECKSUM_KEY),
  };
}

let payosInfoByOrderCode: Map<number, PayosPaymentLinkInfo>;
let sentSystemEmails: Array<{ to: string; subject: string; attachmentsCount: number; pdfSize: number }>;

describe("Phase 2 Batch 2 — Gói c (Orders, payOS, Webhooks, Promo, Receipt, Checkout)", () => {
  const prevEnv = { ...process.env };

  beforeEach(() => {
    process.env.BILLING_ENABLED = "true";
    process.env.SAAS_ENABLED = "true";
    process.env.PAYOS_CLIENT_ID = "client-id-dummy";
    process.env.PAYOS_API_KEY = "api-key-dummy";
    process.env.PAYOS_CHECKSUM_KEY = TEST_CHECKSUM_KEY;
    delete process.env.PAYMENT_BANK_NAME;
    delete process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID;
    delete process.env.GA4_API_SECRET;

    setBillingClock(() => new Date("2026-11-18T10:00:00.000Z"));
    payosInfoByOrderCode = new Map();
    sentSystemEmails = [];

    mockState.planPrices = [
      { id: "pp-1", plan: "STANDARD", cycle: "MONTHLY", priceVnd: 49000, isActive: true },
      { id: "pp-2", plan: "STANDARD", cycle: "YEARLY", priceVnd: 490000, isActive: true },
      { id: "pp-3", plan: "PREMIUM", cycle: "MONTHLY", priceVnd: 99000, isActive: true },
      { id: "pp-4", plan: "PREMIUM", cycle: "YEARLY", priceVnd: 990000, isActive: true },
    ];
    mockState.eventTierPrices = [
      {
        id: "etp-1",
        tier: "SINGLE",
        displayName: "Lẻ 1 sự kiện",
        priceVnd: 29000,
        guestCap: 100,
        isActive: true,
      },
    ];
    mockState.tenants = [
      {
        id: TENANT_A_ID,
        name: "Công ty Bất động sản Hưng Thịnh",
        slug: "hung-thinh",
        status: "ACTIVE",
        plan: "STANDARD",
        planKey: "STANDARD",
        registrationSource: "TRIAL",
        planStartedAt: "2026-11-10T00:00:00.000Z",
        planExpiresAt: "2026-11-24T00:00:00.000Z",
        contactEmail: "billing-a@hungthinh.vn",
        contactName: "Nguyễn Minh",
        contactPhone: "0901234567",
        maxCustomDomainsPerEvent: 1,
      },
      {
        id: TENANT_B_ID,
        name: "Tổ chức Sự kiện Sao Mai",
        slug: "sao-mai",
        status: "ACTIVE",
        plan: "STANDARD",
        planKey: "STANDARD",
        registrationSource: "TRIAL",
        planStartedAt: "2026-11-01T00:00:00.000Z",
        planExpiresAt: "2026-11-15T00:00:00.000Z",
        contactEmail: "billing-b@saomai.vn",
        contactName: "Trần Lan",
        contactPhone: "0907654321",
        maxCustomDomainsPerEvent: 1,
      },
    ];
    mockState.users = [
      {
        id: ADMIN_A_ID,
        tenantId: TENANT_A_ID,
        role: "ADMIN",
        name: "Admin A",
        email: "admin-a@hungthinh.vn",
        isActive: true,
        inviteState: "ACCEPTED",
      },
      {
        id: RECEPT_A_ID,
        tenantId: TENANT_A_ID,
        role: "RECEPTIONIST",
        name: "Lễ tân A",
        email: "recept-a@hungthinh.vn",
        isActive: true,
        inviteState: "ACCEPTED",
      },
      {
        id: ADMIN_B_ID,
        tenantId: TENANT_B_ID,
        role: "ADMIN",
        name: "Admin B",
        email: "admin-b@saomai.vn",
        isActive: true,
        inviteState: "ACCEPTED",
      },
    ];
    mockState.events = [
      {
        id: EVENT_FUTURE_ID,
        tenantId: TENANT_A_ID,
        name: "Lễ mở bán Khu Đông",
        slug: "le-mo-ban-khu-dong",
        startsAt: "2026-12-20T09:00:00+07:00",
        endsAt: "2026-12-20T12:00:00+07:00",
        status: "OPEN",
        deletedAt: null,
      },
      {
        id: EVENT_PAST_ID,
        tenantId: TENANT_A_ID,
        name: "Sự kiện đã diễn ra",
        slug: "su-kien-cu",
        startsAt: "2026-11-10T09:00:00+07:00",
        endsAt: "2026-11-10T12:00:00+07:00",
        status: "CLOSED",
        deletedAt: null,
      },
    ];
    mockState.promoCodes = [];
    mockState.orderCounters = [];
    mockState.orders = [];
    mockState.payments = [];
    mockState.paymentWebhookEvents = [];
    mockState.promoRedemptions = [];
    mockState.subscriptions = [];
    mockState.unmatchedPayments = [];
    mockState.systemEmailLogs = [];
    mockState.jobs = [];
    mockState.audits = [];
    mockState.txQueue = Promise.resolve();

    setPayosAdapterForTests({
      async createPaymentLink(input) {
        const info: PayosPaymentLinkInfo = {
          id: `plink-${input.orderCode}`,
          orderCode: input.orderCode,
          amount: input.amount,
          amountPaid: 0,
          amountRemaining: input.amount,
          status: "PENDING",
          transactions: [],
        };
        payosInfoByOrderCode.set(input.orderCode, info);
        return {
          paymentLinkId: info.id,
          checkoutUrl: `https://pay.payos.vn/web/${input.orderCode}`,
          qrCode: `00020101021238570010A000000727012700069704220113${input.orderCode}`,
          orderCode: input.orderCode,
          amount: input.amount,
          status: "PENDING",
        };
      },
      async getPaymentLinkInformation(orderCode) {
        const found = payosInfoByOrderCode.get(orderCode);
        if (!found) {
          return {
            id: `plink-${orderCode}`,
            orderCode,
            amount: 0,
            amountPaid: 0,
            amountRemaining: 0,
            status: "PENDING",
            transactions: [],
          };
        }
        return found;
      },
    });

    setSystemEmailAdapterForTests({
      async sendEmail(_settings, opts) {
        const pdfAtt = opts.attachments?.find((a) => a.contentType === "application/pdf");
        sentSystemEmails.push({
          to: opts.to,
          subject: opts.subject,
          attachmentsCount: opts.attachments?.length || 0,
          pdfSize: pdfAtt ? pdfAtt.content.length : 0,
        });
        return { success: true, messageId: "sys-1", provider: "MOCK", fromDomain: "picity.vn" };
      },
    });
  });

  afterEach(() => {
    resetBillingClock();
    setPayosAdapterForTests(null);
    setSystemEmailAdapterForTests(null);
    setTrackingFetchForTests(null);
    process.env = { ...prevEnv };
  });

  it("P2-05: B2-04 -> B2-06 signed payOS payment activates subscription, creates 15m link/reuse, attaches PDF receipt & hides plan codes", async () => {
    const createReq = authedRequest("https://checkin.picity.vn/api/billing/orders", {
      body: {
        kind: "SUBSCRIPTION",
        plan: "PREMIUM",
        cycle: "MONTHLY",
        utmSource: "google",
        utmMedium: "cpc",
        utmCampaign: "launch_q4",
      },
    });

    const createRes = await postOrderRoute(createReq);
    expect(createRes.status).toBe(201);
    const createdBody = await createRes.json();
    expect(createdBody.orderDisplayCode).toBe("PICITY-20261118-0001");
    expect(createdBody.planDisplayName).toBe("Nâng cao");
    expect(createdBody.amountVnd).toBe(99000);
    expect(createdBody.status).toBe("PENDING");
    expect(createdBody.checkoutUrl).toContain("https://pay.payos.vn/web/");
    expect(createdBody.qrCode).toBeTruthy();
    expect(JSON.stringify(createdBody)).not.toMatch(/\b(STANDARD|PREMIUM|CUSTOM|INTERNAL)\b/);

    // Same tenant calling POST again reuses unexpired PENDING order (200 reused: true)
    const reuseRes = await postOrderRoute(
      authedRequest("https://checkin.picity.vn/api/billing/orders", {
        body: { kind: "SUBSCRIPTION", plan: "STANDARD", cycle: "MONTHLY" },
      })
    );
    expect(reuseRes.status).toBe(200);
    const reusedBody = await reuseRes.json();
    expect(reusedBody.reused).toBe(true);
    expect(reusedBody.id).toBe(createdBody.id);
    expect(reusedBody.checkoutUrl).toBe(createdBody.checkoutUrl);

    // Prepare payOS link confirmation info (§6.4 step 6)
    const dbOrder = mockState.orders[0];
    payosInfoByOrderCode.set(dbOrder.payosOrderCode, {
      id: dbOrder.payosPaymentLinkId,
      orderCode: dbOrder.payosOrderCode,
      amount: 99000,
      amountPaid: 99000,
      amountRemaining: 0,
      status: "PAID",
      transactions: [{ reference: "FT2632299991", amount: 99000 }],
    });

    const webhookPayload = makeSignedWebhook({
      orderCode: dbOrder.payosOrderCode,
      amount: 99000,
      reference: "FT2632299991",
    });

    const webhookRes = await postPayosWebhookRoute(
      new NextRequest("https://checkin.picity.vn/api/webhooks/payos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(webhookPayload),
      })
    );
    expect(webhookRes.status).toBe(200);
    const whBody = await webhookRes.json();
    expect(whBody.status).toBe("PAID");

    expect(mockState.orders[0].status).toBe("PAID");
    expect(mockState.orders[0].paidAmount).toBe(99000);
    expect(mockState.payments).toHaveLength(1);
    expect(mockState.payments[0].kind).toBe("FULL");
    expect(mockState.subscriptions).toHaveLength(1);
    expect(mockState.subscriptions[0].plan).toBe("PREMIUM");
    expect(mockState.tenants[0].plan).toBe("PREMIUM");
    expect(mockState.tenants[0].maxCustomDomainsPerEvent).toBeNull();

    // Receipt email queued & sent with PDF attachment via system_email_logs
    expect(sentSystemEmails).toHaveLength(1);
    expect(sentSystemEmails[0].attachmentsCount).toBe(1);
    expect(sentSystemEmails[0].pdfSize).toBeGreaterThan(2000);
    expect(mockState.systemEmailLogs).toHaveLength(1);
    expect(mockState.systemEmailLogs[0].template).toBe("PAYMENT_RECEIPT");
    expect(mockState.systemEmailLogs[0].status).toBe("SENT");

    // GET order detail returns receiptUrl and clears active checkoutUrl
    const detailRes = await getOrderRoute(
      authedRequest(`https://checkin.picity.vn/api/billing/orders/${dbOrder.id}`, {
        method: "GET",
      }),
      { params: Promise.resolve({ id: dbOrder.id }) }
    );
    expect(detailRes.status).toBe(200);
    const detailBody = await detailRes.json();
    expect(detailBody.status).toBe("PAID");
    expect(detailBody.receiptUrl).toBe(`/api/billing/receipts/${dbOrder.id}`);
    expect(detailBody.checkoutUrl).toBeNull();
  });

  it("P2-06: random 52-bit payOS orderCode (not timestamp) & <= 9-char alphanumeric description", () => {
    const codes = new Set<number>();
    for (let i = 0; i < 25; i++) {
      const code = generatePayosOrderCode();
      expect(Number.isSafeInteger(code)).toBe(true);
      expect(code).toBeGreaterThanOrEqual(100_000_000);
      expect(code).toBeLessThan(Number.MAX_SAFE_INTEGER);
      codes.add(code);
    }
    expect(codes.size).toBe(25);

    const desc1 = buildPayosDescription("PICITY-20261118-0001");
    const desc2 = buildPayosDescription("PICITY-20261118-0042");
    expect(desc1.length).toBeLessThanOrEqual(9);
    expect(desc2.length).toBeLessThanOrEqual(9);
    expect(desc1).toMatch(/^[A-Z0-9]+$/);
    expect(desc1).not.toBe(desc2);
    expect(PAYOS_MIN_AMOUNT_VND).toBe(2000);
  });

  it("P2-07 & P2-23: partial payment waits without activating, handles out-of-order completion cleanly", async () => {
    await postOrderRoute(
      authedRequest("https://checkin.picity.vn/api/billing/orders", {
        body: { kind: "SUBSCRIPTION", plan: "STANDARD", cycle: "MONTHLY" },
      })
    );
    const order = mockState.orders[0]; // 49,000đ

    // Second transfer arrives BEFORE first (19,000đ first, then 30,000đ)
    payosInfoByOrderCode.set(order.payosOrderCode, {
      id: order.payosPaymentLinkId,
      orderCode: order.payosOrderCode,
      amount: 49000,
      amountPaid: 19000,
      amountRemaining: 30000,
      status: "PROCESSING",
      transactions: [{ reference: "FT-PART-2", amount: 19000 }],
    });

    const w1 = await handlePayosWebhook(
      makeSignedWebhook({
        orderCode: order.payosOrderCode,
        amount: 19000,
        reference: "FT-PART-2",
        transactionDateTime: "2026-11-18T10:04:00.000Z",
      })
    );
    expect(w1.status).toBe("PARTIALLY_PAID");
    expect(w1.remainingAmountVnd).toBe(30000);
    expect(mockState.orders[0].status).toBe("PARTIALLY_PAID");
    expect(mockState.subscriptions).toHaveLength(0);

    // Remaining 30,000đ arrives
    payosInfoByOrderCode.set(order.payosOrderCode, {
      id: order.payosPaymentLinkId,
      orderCode: order.payosOrderCode,
      amount: 49000,
      amountPaid: 49000,
      amountRemaining: 0,
      status: "PAID",
      transactions: [
        { reference: "FT-PART-1", amount: 30000 },
        { reference: "FT-PART-2", amount: 19000 },
      ],
    });

    const w2 = await handlePayosWebhook(
      makeSignedWebhook({
        orderCode: order.payosOrderCode,
        amount: 30000,
        reference: "FT-PART-1",
        transactionDateTime: "2026-11-18T10:03:00.000Z",
      })
    );
    expect(w2.status).toBe("PAID");
    expect(mockState.orders[0].status).toBe("PAID");
    expect(mockState.orders[0].paidAmount).toBe(49000);
    expect(mockState.subscriptions).toHaveLength(1);
    expect(mockState.payments.map((p) => p.kind)).toEqual(["PARTIAL", "FULL"]);
  });

  it("P2-08 & P2-31: PARTIALLY_PAID order expiring on read marks EXPIRED, holds funds in unmatched_payments & emails HELD_FUNDS_NOTICE", async () => {
    await postOrderRoute(
      authedRequest("https://checkin.picity.vn/api/billing/orders", {
        body: { kind: "SUBSCRIPTION", plan: "STANDARD", cycle: "MONTHLY" },
      })
    );
    const order = mockState.orders[0];

    payosInfoByOrderCode.set(order.payosOrderCode, {
      id: order.payosPaymentLinkId,
      orderCode: order.payosOrderCode,
      amount: 49000,
      amountPaid: 20000,
      amountRemaining: 29000,
      status: "PROCESSING",
      transactions: [{ reference: "FT-HOLD-1", amount: 20000 }],
    });
    await handlePayosWebhook(
      makeSignedWebhook({ orderCode: order.payosOrderCode, amount: 20000, reference: "FT-HOLD-1" })
    );

    // Advance past 15-minute expiry window
    setBillingClock(() => new Date("2026-11-18T10:16:00.000Z"));

    const getRes = await getOrderRoute(
      authedRequest(`https://checkin.picity.vn/api/billing/orders/${order.id}`, { method: "GET" }),
      { params: Promise.resolve({ id: order.id }) }
    );
    expect(getRes.status).toBe(200);
    const body = await getRes.json();
    expect(body.status).toBe("EXPIRED");
    expect(body.checkoutUrl).toBeNull();
    expect(mockState.unmatchedPayments).toHaveLength(1);
    expect(mockState.unmatchedPayments[0]).toMatchObject({
      tenantId: TENANT_A_ID,
      orderId: order.id,
      amountVnd: 20000,
      status: "UNRESOLVED",
    });
    expect(mockState.systemEmailLogs).toHaveLength(1);
    expect(mockState.systemEmailLogs[0].template).toBe("HELD_FUNDS_NOTICE");
    expect(mockState.systemEmailLogs[0].status).toBe("SENT");
  });

  it("P2-09 & P2-42: duplicate & concurrent webhooks remain strictly idempotent without double extension", async () => {
    await postOrderRoute(
      authedRequest("https://checkin.picity.vn/api/billing/orders", {
        body: { kind: "SUBSCRIPTION", plan: "STANDARD", cycle: "MONTHLY" },
      })
    );
    const order = mockState.orders[0];
    payosInfoByOrderCode.set(order.payosOrderCode, {
      id: order.payosPaymentLinkId,
      orderCode: order.payosOrderCode,
      amount: 49000,
      amountPaid: 49000,
      amountRemaining: 0,
      status: "PAID",
      transactions: [{ reference: "FT-CONC-1", amount: 49000 }],
    });

    const p1 = makeSignedWebhook({
      orderCode: order.payosOrderCode,
      amount: 49000,
      reference: "FT-CONC-1",
    });
    const p2 = makeSignedWebhook({
      orderCode: order.payosOrderCode,
      amount: 49000,
      reference: "FT-CONC-1",
    });
    const p3DifferentRef = makeSignedWebhook({
      orderCode: order.payosOrderCode,
      amount: 49000,
      reference: "FT-CONC-RETRY-2",
    });

    const results = await Promise.all([
      handlePayosWebhook(p1),
      handlePayosWebhook(p2),
      handlePayosWebhook(p3DifferentRef),
    ]);

    const paidOnes = results.filter((r) => r.status === "PAID");
    expect(paidOnes).toHaveLength(1);
    expect(mockState.subscriptions).toHaveLength(1);
    expect(mockState.payments).toHaveLength(1);
    expect(mockState.tenants[0].planExpiresAt).toBe("2026-12-18T10:05:00.000Z");
  });

  it("P2-10: tampered or missing payOS webhook signature returns 400 PAYMENT_SIGNATURE_INVALID", async () => {
    await postOrderRoute(
      authedRequest("https://checkin.picity.vn/api/billing/orders", {
        body: { kind: "SUBSCRIPTION", plan: "STANDARD", cycle: "MONTHLY" },
      })
    );
    const order = mockState.orders[0];

    const badWebhook = makeSignedWebhook({
      orderCode: order.payosOrderCode,
      amount: 49000,
      reference: "FT-BAD-SIG",
      checksumKey: "wrong-checksum-key-1234567890",
    });

    const res = await postPayosWebhookRoute(
      new NextRequest("https://checkin.picity.vn/api/webhooks/payos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(badWebhook),
      })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe("PAYMENT_SIGNATURE_INVALID");
    expect(mockState.orders[0].status).toBe("PENDING");
    expect(mockState.subscriptions).toHaveLength(0);
  });

  it("P2-17: BILLING_ENABLED=false disables checkout/promo APIs (404) while payOS webhook remains active", async () => {
    await postOrderRoute(
      authedRequest("https://checkin.picity.vn/api/billing/orders", {
        body: { kind: "SUBSCRIPTION", plan: "STANDARD", cycle: "MONTHLY" },
      })
    );
    const order = mockState.orders[0];
    payosInfoByOrderCode.set(order.payosOrderCode, {
      id: order.payosPaymentLinkId,
      orderCode: order.payosOrderCode,
      amount: 49000,
      amountPaid: 49000,
      amountRemaining: 0,
      status: "PAID",
      transactions: [{ reference: "FT-KILLSWITCH-1", amount: 49000 }],
    });

    // Turn billing kill-switch OFF
    process.env.BILLING_ENABLED = "false";

    const createRes = await postOrderRoute(
      authedRequest("https://checkin.picity.vn/api/billing/orders", {
        body: { kind: "SUBSCRIPTION", plan: "PREMIUM", cycle: "MONTHLY" },
      })
    );
    expect(createRes.status).toBe(404);

    const getRes = await getOrderRoute(
      authedRequest(`https://checkin.picity.vn/api/billing/orders/${order.id}`, { method: "GET" }),
      { params: Promise.resolve({ id: order.id }) }
    );
    expect(getRes.status).toBe(404);

    const promoRes = await postPromoValidateRoute(
      authedRequest("https://checkin.picity.vn/api/billing/promo-validate", {
        body: { code: "SALE50", kind: "SUBSCRIPTION", plan: "STANDARD", cycle: "MONTHLY" },
      })
    );
    expect(promoRes.status).toBe(404);

    // Webhook MUST STILL work so money received in transit is never lost
    const whRes = await postPayosWebhookRoute(
      new NextRequest("https://checkin.picity.vn/api/webhooks/payos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          makeSignedWebhook({
            orderCode: order.payosOrderCode,
            amount: 49000,
            reference: "FT-KILLSWITCH-1",
          })
        ),
      })
    );
    expect(whRes.status).toBe(200);
    expect(mockState.orders[0].status).toBe("PAID");
    expect(mockState.subscriptions).toHaveLength(1);
  });

  it("P2-18: generates valid Vietnamese PDF receipt with Be Vietnam Pro fonts & no VAT/plan-code leaks", async () => {
    const pdf = await renderOrderReceiptPdfBuffer({
      orderDisplayCode: "PICITY-20261118-0007",
      kind: "SUBSCRIPTION",
      plan: "PREMIUM",
      cycle: "YEARLY",
      validFrom: "2026-11-18T10:00:00.000Z",
      validUntil: "2027-11-18T10:00:00.000Z",
      tenantName: "Công ty Địa Ốc Phương Đông — Quận Thủ Đức",
      tenantEmail: "ketoan@phuongdong.vn",
      originalAmountVnd: 990000,
      upgradeCreditVnd: 29000,
      discountAmountVnd: 100000,
      amountVnd: 861000,
      paidAmount: 861000,
      paidAt: "2026-11-18T10:02:00.000Z",
      paymentMethodLabel: "payOS — Chuyển khoản QR",
      bankRef: "FT2632200077",
    });

    expect(pdf.subarray(0, 5).toString("utf8")).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(5000);
    const loadedPdf = await PDFDocument.load(pdf);
    expect(loadedPdf.getPageCount()).toBe(1);
    const pdfAscii = pdf.toString("latin1");
    expect(pdfAscii).not.toMatch(/\b(STANDARD|PREMIUM|CUSTOM|INTERNAL)\b/);
  });

  it("P2-24 & P2-50: late payment after EXPIRED logs ORDER_EXPIRED, inserts unmatched_payments with tenantId & orderId, emails LATE_PAYMENT_NOTICE", async () => {
    await postOrderRoute(
      authedRequest("https://checkin.picity.vn/api/billing/orders", {
        body: { kind: "SUBSCRIPTION", plan: "STANDARD", cycle: "MONTHLY" },
      })
    );
    const order = mockState.orders[0];
    setBillingClock(() => new Date("2026-11-18T10:25:00.000Z"));

    payosInfoByOrderCode.set(order.payosOrderCode, {
      id: order.payosPaymentLinkId,
      orderCode: order.payosOrderCode,
      amount: 49000,
      amountPaid: 49000,
      amountRemaining: 0,
      status: "PAID",
      transactions: [{ reference: "FT-LATE-1", amount: 49000 }],
    });

    const whRes = await handlePayosWebhook(
      makeSignedWebhook({
        orderCode: order.payosOrderCode,
        amount: 49000,
        reference: "FT-LATE-1",
      })
    );
    expect(whRes.ignoredReason).toBe("ORDER_EXPIRED");
    expect(mockState.orders[0].status).toBe("EXPIRED");
    expect(mockState.subscriptions).toHaveLength(0);
    expect(mockState.paymentWebhookEvents[0].ignoredReason).toBe("ORDER_EXPIRED");

    expect(mockState.unmatchedPayments).toHaveLength(1);
    expect(mockState.unmatchedPayments[0]).toMatchObject({
      amountVnd: 49000,
      bankRef: "FT-LATE-1",
      tenantId: TENANT_A_ID,
      orderId: order.id,
      status: "UNRESOLVED",
    });
    expect(mockState.systemEmailLogs).toHaveLength(1);
    expect(mockState.systemEmailLogs[0].template).toBe("LATE_PAYMENT_NOTICE");
  });

  it("P2-28: sends server-side GA4 payment_success ONCE per paid order with UTMs & zero PII", async () => {
    process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID = "G-TEST12345";
    process.env.GA4_API_SECRET = "ga4-secret-test";

    const ga4Calls: Array<{ url: string; body: string }> = [];
    setTrackingFetchForTests((async (url: string | URL | Request, init?: RequestInit) => {
      ga4Calls.push({ url: String(url), body: String(init?.body || "") });
      return new Response(null, { status: 204 });
    }) as typeof fetch);

    await postOrderRoute(
      authedRequest("https://checkin.picity.vn/api/billing/orders", {
        body: {
          kind: "SUBSCRIPTION",
          plan: "STANDARD",
          cycle: "MONTHLY",
          utmSource: "facebook",
          utmMedium: "paid_social",
          utmCampaign: "nov_promo",
        },
      })
    );
    const order = mockState.orders[0];
    payosInfoByOrderCode.set(order.payosOrderCode, {
      id: order.payosPaymentLinkId,
      orderCode: order.payosOrderCode,
      amount: 49000,
      amountPaid: 49000,
      amountRemaining: 0,
      status: "PAID",
      transactions: [{ reference: "FT-GA4-1", amount: 49000 }],
    });

    await handlePayosWebhook(
      makeSignedWebhook({ orderCode: order.payosOrderCode, amount: 49000, reference: "FT-GA4-1" })
    );
    // Repeat webhook with same reference must not re-fire GA4
    await handlePayosWebhook(
      makeSignedWebhook({ orderCode: order.payosOrderCode, amount: 49000, reference: "FT-GA4-1" })
    );

    expect(ga4Calls).toHaveLength(1);
    expect(ga4Calls[0].body).toContain('"payment_success"');
    expect(ga4Calls[0].body).toContain('"facebook"');
    expect(ga4Calls[0].body).not.toContain("billing-a@hungthinh.vn");
    expect(ga4Calls[0].body).not.toContain("0901234567");
    expect(mockState.orders[0].conversionSent).toBe(true);
  });

  it("P2-29 & P2-52: promo code validation errors + cap enforced ONLY on create/validate (never blocked at webhook activation)", async () => {
    mockState.promoCodes.push(
      {
        id: "promo-1",
        code: "GIAM10K",
        discountType: "FIXED_VND",
        discountValue: 10000,
        appliesToPlan: "STANDARD",
        appliesToCycle: "MONTHLY",
        validFrom: "2026-11-01T00:00:00.000Z",
        validTo: "2026-12-31T00:00:00.000Z",
        maxUses: 1,
        maxUsesPerTenant: 1,
        isActive: true,
      },
      {
        id: "promo-exp",
        code: "HETHAN20",
        discountType: "PERCENT",
        discountValue: 20,
        appliesToPlan: "ALL",
        appliesToCycle: "ALL",
        validFrom: "2026-10-01T00:00:00.000Z",
        validTo: "2026-11-10T00:00:00.000Z",
        maxUses: 10,
        maxUsesPerTenant: 1,
        isActive: true,
      },
      {
        id: "promo-low",
        code: "CON1000",
        discountType: "FIXED_VND",
        discountValue: 48000,
        appliesToPlan: "STANDARD",
        appliesToCycle: "MONTHLY",
        validFrom: "2026-11-01T00:00:00.000Z",
        validTo: null,
        maxUses: null,
        maxUsesPerTenant: 5,
        isActive: true,
      }
    );

    const notFound = await postPromoValidateRoute(
      authedRequest("https://checkin.picity.vn/api/billing/promo-validate", {
        body: { code: "NOPE99", kind: "SUBSCRIPTION", plan: "STANDARD", cycle: "MONTHLY" },
      })
    );
    expect(notFound.status).toBe(404);
    expect((await notFound.json()).code).toBe("PROMO_NOT_FOUND");

    const expired = await postPromoValidateRoute(
      authedRequest("https://checkin.picity.vn/api/billing/promo-validate", {
        body: { code: "HETHAN20", kind: "SUBSCRIPTION", plan: "STANDARD", cycle: "MONTHLY" },
      })
    );
    expect(expired.status).toBe(422);
    expect((await expired.json()).code).toBe("PROMO_EXPIRED");

    const wrongPlan = await postPromoValidateRoute(
      authedRequest("https://checkin.picity.vn/api/billing/promo-validate", {
        body: { code: "GIAM10K", kind: "SUBSCRIPTION", plan: "PREMIUM", cycle: "MONTHLY" },
      })
    );
    expect(wrongPlan.status).toBe(422);
    expect((await wrongPlan.json()).code).toBe("PROMO_NOT_APPLICABLE");

    const belowMin = await postPromoValidateRoute(
      authedRequest("https://checkin.picity.vn/api/billing/promo-validate", {
        body: { code: "CON1000", kind: "SUBSCRIPTION", plan: "STANDARD", cycle: "MONTHLY" },
      })
    );
    expect(belowMin.status).toBe(422);
    expect((await belowMin.json()).code).toBe("PROMO_BELOW_MINIMUM");

    // Tenant A creates order with GIAM10K (maxUses = 1) -> 39,000đ
    const orderA = await postOrderRoute(
      authedRequest("https://checkin.picity.vn/api/billing/orders", {
        body: {
          kind: "SUBSCRIPTION",
          plan: "STANDARD",
          cycle: "MONTHLY",
          promoCode: "giam10k",
        },
      })
    );
    expect(orderA.status).toBe(201);
    const bodyA = await orderA.json();
    expect(bodyA.discountAmountVnd).toBe(10000);
    expect(bodyA.amountVnd).toBe(39000);

    // Tenant B tries GIAM10K while Tenant A holds unexpired PENDING slot -> 422 PROMO_EXHAUSTED
    const orderB = await postOrderRoute(
      authedRequest("https://checkin.picity.vn/api/billing/orders", {
        userId: ADMIN_B_ID,
        tenantId: TENANT_B_ID,
        body: {
          kind: "SUBSCRIPTION",
          plan: "STANDARD",
          cycle: "MONTHLY",
          promoCode: "GIAM10K",
        },
      })
    );
    expect(orderB.status).toBe(422);
    expect((await orderB.json()).error.code).toBe("PROMO_EXHAUSTED");

    // Super Admin edits promo to expire or lowers maxUses after order creation -> P2-52 webhook MUST STILL activate!
    mockState.promoCodes[0].isActive = false;
    mockState.promoCodes[0].validTo = "2026-11-17T00:00:00.000Z";

    const dbOrderA = mockState.orders[0];
    payosInfoByOrderCode.set(dbOrderA.payosOrderCode, {
      id: dbOrderA.payosPaymentLinkId,
      orderCode: dbOrderA.payosOrderCode,
      amount: 39000,
      amountPaid: 39000,
      amountRemaining: 0,
      status: "PAID",
      transactions: [{ reference: "FT-PROMO-OK", amount: 39000 }],
    });

    const whRes = await handlePayosWebhook(
      makeSignedWebhook({
        orderCode: dbOrderA.payosOrderCode,
        amount: 39000,
        reference: "FT-PROMO-OK",
      })
    );
    expect(whRes.status).toBe("PAID");
    expect(mockState.orders[0].status).toBe("PAID");
    expect(mockState.promoRedemptions).toHaveLength(1);
    expect(mockState.promoRedemptions[0].discountAmountVnd).toBe(10000);
  });

  it("P2-34 & P2-49 & P2-44: EVENT order isolates tenant.plan, rejects past events, credits snapshot amount on upgrade & handles 30d/365d expiry", async () => {
    // Rejects past events
    const pastRes = await postOrderRoute(
      authedRequest("https://checkin.picity.vn/api/billing/orders", {
        body: { kind: "EVENT", eventId: EVENT_PAST_ID },
      })
    );
    expect(pastRes.status).toBe(422);
    expect((await pastRes.json()).error.code).toBe("ORDER_EVENT_PAST");

    // Client attempts passing tampered tier -> server ignores and sets SINGLE (29,000đ)
    const evOrderRes = await postOrderRoute(
      authedRequest("https://checkin.picity.vn/api/billing/orders", {
        body: { kind: "EVENT", eventId: EVENT_FUTURE_ID, tier: "UNLIMITED_HACK" },
      })
    );
    expect(evOrderRes.status).toBe(201);
    const evOrderBody = await evOrderRes.json();
    expect(evOrderBody.kind).toBe("EVENT");
    expect(evOrderBody.amountVnd).toBe(29000);
    expect(mockState.orders[0].tier).toBe("SINGLE");
    expect(mockState.orders[0].plan).toBeNull();
    expect(mockState.orders[0].cycle).toBeNull();
    expect(mockState.orders[0].validUntil).toBe("2026-12-20T16:59:59.000Z"); // 23:59:59+07:00

    // Pay EVENT order -> MUST NOT touch tenants.plan/planExpiresAt or insert subscriptions (P2-34)
    const beforeExpiresAt = mockState.tenants[0].planExpiresAt;
    payosInfoByOrderCode.set(mockState.orders[0].payosOrderCode, {
      id: mockState.orders[0].payosPaymentLinkId,
      orderCode: mockState.orders[0].payosOrderCode,
      amount: 29000,
      amountPaid: 29000,
      amountRemaining: 0,
      status: "PAID",
      transactions: [{ reference: "FT-EV-1", amount: 29000 }],
    });
    await handlePayosWebhook(
      makeSignedWebhook({
        orderCode: mockState.orders[0].payosOrderCode,
        amount: 29000,
        reference: "FT-EV-1",
      })
    );
    expect(mockState.orders[0].status).toBe("PAID");
    expect(mockState.tenants[0].plan).toBe("STANDARD");
    expect(mockState.tenants[0].planExpiresAt).toBe(beforeExpiresAt);
    expect(mockState.subscriptions).toHaveLength(0);

    // Duplicate EVENT order for covered event -> 422 ORDER_EVENT_COVERED
    const dupEvRes = await postOrderRoute(
      authedRequest("https://checkin.picity.vn/api/billing/orders", {
        body: { kind: "EVENT", eventId: EVENT_FUTURE_ID },
      })
    );
    expect(dupEvRes.status).toBe(422);
    expect((await dupEvRes.json()).error.code).toBe("ORDER_EVENT_COVERED");

    // P2-49: Super Admin raises event tier price to 99,000đ -> upgrade credit stays 29,000đ (order snapshot!)
    mockState.eventTierPrices[0].priceVnd = 99000;
    const subUpgradeRes = await postOrderRoute(
      authedRequest("https://checkin.picity.vn/api/billing/orders", {
        body: { kind: "SUBSCRIPTION", plan: "STANDARD", cycle: "MONTHLY" },
      })
    );
    expect(subUpgradeRes.status).toBe(201);
    const subUpgradeBody = await subUpgradeRes.json();
    expect(subUpgradeBody.originalAmountVnd).toBe(49000);
    expect(subUpgradeBody.upgradeCreditVnd).toBe(29000);
    expect(subUpgradeBody.amountVnd).toBe(20000);

    const subOrder = mockState.orders[1];
    payosInfoByOrderCode.set(subOrder.payosOrderCode, {
      id: subOrder.payosPaymentLinkId,
      orderCode: subOrder.payosOrderCode,
      amount: 20000,
      amountPaid: 20000,
      amountRemaining: 0,
      status: "PAID",
      transactions: [{ reference: "FT-SUB-UP-1", amount: 20000 }],
    });
    await handlePayosWebhook(
      makeSignedWebhook({
        orderCode: subOrder.payosOrderCode,
        amount: 20000,
        reference: "FT-SUB-UP-1",
        transactionDateTime: "2026-11-18T10:10:00.000Z",
      })
    );
    // Upgraded from TRIAL -> starts 30 days from payment timestamp
    expect(mockState.tenants[0].planExpiresAt).toBe("2026-12-18T10:10:00.000Z");

    // Same-plan renewal while ACTIVE extends existing planExpiresAt by 365 days (no credit double-count!)
    setBillingClock(() => new Date("2026-11-28T10:00:00.000Z"));
    const renewRes = await postOrderRoute(
      authedRequest("https://checkin.picity.vn/api/billing/orders", {
        body: { kind: "SUBSCRIPTION", plan: "STANDARD", cycle: "YEARLY" },
      })
    );
    expect(renewRes.status).toBe(201);
    const renewBody = await renewRes.json();
    expect(renewBody.upgradeCreditVnd).toBe(0);
    expect(renewBody.amountVnd).toBe(490000);

    const renewOrder = mockState.orders[2];
    payosInfoByOrderCode.set(renewOrder.payosOrderCode, {
      id: renewOrder.payosPaymentLinkId,
      orderCode: renewOrder.payosOrderCode,
      amount: 490000,
      amountPaid: 490000,
      amountRemaining: 0,
      status: "PAID",
      transactions: [{ reference: "FT-RENEW-1", amount: 490000 }],
    });
    await handlePayosWebhook(
      makeSignedWebhook({
        orderCode: renewOrder.payosOrderCode,
        amount: 490000,
        reference: "FT-RENEW-1",
        transactionDateTime: "2026-11-28T10:05:00.000Z",
      })
    );
    // 2026-12-18T10:10:00.000Z + 365 days = 2027-12-18T10:10:00.000Z
    expect(mockState.tenants[0].planExpiresAt).toBe("2027-12-18T10:10:00.000Z");
  });

  it("P2-51: overpayment creates FULL + OVERPAID sharing bankRef + unmatched_payments; 0đ promo uses PROMO_FREE without calling payOS", async () => {
    // 1. Overpayment test
    await postOrderRoute(
      authedRequest("https://checkin.picity.vn/api/billing/orders", {
        body: { kind: "SUBSCRIPTION", plan: "STANDARD", cycle: "MONTHLY" },
      })
    );
    const order = mockState.orders[0]; // 49,000đ
    payosInfoByOrderCode.set(order.payosOrderCode, {
      id: order.payosPaymentLinkId,
      orderCode: order.payosOrderCode,
      amount: 49000,
      amountPaid: 65000,
      amountRemaining: 0,
      status: "PAID",
      transactions: [{ reference: "FT-OVER-999", amount: 65000 }],
    });

    const overRes = await handlePayosWebhook(
      makeSignedWebhook({
        orderCode: order.payosOrderCode,
        amount: 65000,
        reference: "FT-OVER-999",
      })
    );
    expect(overRes.status).toBe("PAID");
    expect(overRes.overpaidAmountVnd).toBe(16000);
    expect(mockState.payments).toHaveLength(2);
    expect(mockState.payments[0]).toMatchObject({
      orderId: order.id,
      amountVnd: 49000,
      kind: "FULL",
      bankRef: "FT-OVER-999",
    });
    expect(mockState.payments[1]).toMatchObject({
      orderId: order.id,
      amountVnd: 16000,
      kind: "OVERPAID",
      bankRef: "FT-OVER-999",
    });
    expect(mockState.unmatchedPayments).toHaveLength(1);
    expect(mockState.unmatchedPayments[0].amountVnd).toBe(16000);

    // 2. 100% promo 0đ order activates immediately via PROMO_FREE (null bankRef) & skips payOS
    mockState.promoCodes.push({
      id: "promo-free",
      code: "FREE100",
      discountType: "PERCENT",
      discountValue: 100,
      appliesToPlan: "ALL",
      appliesToCycle: "ALL",
      validFrom: "2026-11-01T00:00:00.000Z",
      validTo: null,
      maxUses: 10,
      maxUsesPerTenant: 2,
      isActive: true,
    });

    let payosCreateCalledForFree = false;
    setPayosAdapterForTests({
      async createPaymentLink() {
        payosCreateCalledForFree = true;
        throw new Error("Should not invoke payOS for 0đ order");
      },
      async getPaymentLinkInformation() {
        throw new Error("Should not inspect payOS for 0đ order");
      },
    });

    const freeRes = await postOrderRoute(
      authedRequest("https://checkin.picity.vn/api/billing/orders", {
        userId: ADMIN_B_ID,
        tenantId: TENANT_B_ID,
        body: {
          kind: "SUBSCRIPTION",
          plan: "PREMIUM",
          cycle: "MONTHLY",
          promoCode: "FREE100",
        },
      })
    );
    expect(freeRes.status).toBe(201);
    const freeBody = await freeRes.json();
    expect(freeBody.status).toBe("PAID");
    expect(freeBody.amountVnd).toBe(0);
    expect(payosCreateCalledForFree).toBe(false);

    const freePayment = mockState.payments.find((p) => p.orderId === freeBody.id);
    expect(freePayment).toMatchObject({
      amountVnd: 0,
      bankRef: null,
      kind: "PROMO_FREE",
    });
    expect(mockState.tenants[1].plan).toBe("PREMIUM");
  });

  it("P2-53: concurrent order creations allocate distinct sequential PICITY-YYYYMMDD-NNNN display codes", async () => {
    // 2026-11-18T17:30:00.000Z is 2026-11-19 00:30 in Asia/Ho_Chi_Minh!
    setBillingClock(() => new Date("2026-11-18T17:30:00.000Z"));

    const results = await Promise.all([
      postOrderRoute(
        authedRequest("https://checkin.picity.vn/api/billing/orders", {
          userId: ADMIN_A_ID,
          tenantId: TENANT_A_ID,
          body: { kind: "SUBSCRIPTION", plan: "STANDARD", cycle: "MONTHLY" },
        })
      ),
      postOrderRoute(
        authedRequest("https://checkin.picity.vn/api/billing/orders", {
          userId: ADMIN_B_ID,
          tenantId: TENANT_B_ID,
          body: { kind: "SUBSCRIPTION", plan: "PREMIUM", cycle: "MONTHLY" },
        })
      ),
    ]);

    expect(results[0].status).toBe(201);
    expect(results[1].status).toBe(201);
    const bodies = await Promise.all(results.map((r) => r.json()));
    const codes = bodies.map((b) => b.orderDisplayCode).sort();
    expect(codes).toEqual(["PICITY-20261119-0001", "PICITY-20261119-0002"]);
  });

  it("Isolation & RBAC: SMTP failure does not rollback activation; cross-tenant read returns 403; non-admin gets 403", async () => {
    // RECEPTIONIST cannot create orders
    const forbiddenCreate = await postOrderRoute(
      authedRequest("https://checkin.picity.vn/api/billing/orders", {
        userId: RECEPT_A_ID,
        tenantId: TENANT_A_ID,
        body: { kind: "SUBSCRIPTION", plan: "STANDARD", cycle: "MONTHLY" },
      })
    );
    expect(forbiddenCreate.status).toBe(403);

    await postOrderRoute(
      authedRequest("https://checkin.picity.vn/api/billing/orders", {
        body: { kind: "SUBSCRIPTION", plan: "STANDARD", cycle: "MONTHLY" },
      })
    );
    const order = mockState.orders[0];

    // Cross-tenant GET returns 403
    const crossGet = await getOrderRoute(
      authedRequest(`https://checkin.picity.vn/api/billing/orders/${order.id}`, {
        method: "GET",
        userId: ADMIN_B_ID,
        tenantId: TENANT_B_ID,
      }),
      { params: Promise.resolve({ id: order.id }) }
    );
    expect(crossGet.status).toBe(403);

    // Email failure MUST NOT rollback activation
    setSystemEmailAdapterForTests({
      async sendEmail() {
        return {
          success: false,
          errorMessage: "SMTP connection refused",
          provider: "SMTP",
          fromDomain: "picity.vn",
        };
      },
    });
    payosInfoByOrderCode.set(order.payosOrderCode, {
      id: order.payosPaymentLinkId,
      orderCode: order.payosOrderCode,
      amount: 49000,
      amountPaid: 49000,
      amountRemaining: 0,
      status: "PAID",
      transactions: [{ reference: "FT-SMTP-FAIL", amount: 49000 }],
    });

    const whRes = await handlePayosWebhook(
      makeSignedWebhook({
        orderCode: order.payosOrderCode,
        amount: 49000,
        reference: "FT-SMTP-FAIL",
      })
    );
    expect(whRes.status).toBe("PAID");
    expect(mockState.orders[0].status).toBe("PAID");
    expect(mockState.subscriptions).toHaveLength(1);
    expect(mockState.systemEmailLogs[0].status).toBe("FAILED");
    expect(mockState.jobs[0].status).toBe("QUEUED");
    expect(mockState.audits.some((a) => a.action === "billing.system_email_failed")).toBe(true);
  });

  it("P2-32 & Static scans (§13.2): checkout countdown strings, clock hygiene, zero banned terms/secrets/Zalo, migration 0022 clean", () => {
    expect(formatCountdownMmSs(899)).toBe("14:59");
    expect(formatCountdownMmSs(0)).toBe("00:00");
    expect(ORDER_EXPIRED_NOTICE).toBe(
      "Đơn đã hết hạn — vui lòng tạo đơn mới. Nếu bạn đã chuyển khoản, hệ thống sẽ đối soát và thông báo qua email."
    );

    const checkoutViewSrc = fs.readFileSync(
      path.join(process.cwd(), "components", "billing", "checkout-view.tsx"),
      "utf8"
    );
    expect(checkoutViewSrc).toContain("Link thanh toán hết hạn sau {formatCountdownMmSs");
    expect(checkoutViewSrc).toContain("Đơn đã hết hạn — vui lòng tạo đơn mới.");
    expect(checkoutViewSrc).not.toMatch(/\b(STANDARD|PREMIUM|CUSTOM|INTERNAL)\b/);
    expect(checkoutViewSrc.toLowerCase()).not.toMatch(/\b(zalo|zns|zca|lcd|webhook|embed)\b/);
    expect(checkoutViewSrc).not.toContain("duyệt khung giờ");
    expect(checkoutViewSrc).not.toMatch(/\b(49\.?000|490\.?000|99\.?000|990\.?000|29\.?000)\b/);

    // Clock rule across all lib/billing/*.ts (except clock.ts)
    const billingDir = path.join(process.cwd(), "lib", "billing");
    for (const file of fs.readdirSync(billingDir).filter((f) => f.endsWith(".ts"))) {
      if (file === "clock.ts") continue;
      const src = fs.readFileSync(path.join(billingDir, file), "utf8");
      expect(src).not.toMatch(/\bDate\.now\s*\(/);
      expect(src).not.toMatch(/\bnew\s+Date\s*\(/);
    }

    // Webhook files must never log raw payload
    const webhookRouteSrc = fs.readFileSync(
      path.join(process.cwd(), "app", "api", "webhooks", "payos", "route.ts"),
      "utf8"
    );
    const ordersLibSrc = fs.readFileSync(
      path.join(process.cwd(), "lib", "billing", "orders.ts"),
      "utf8"
    );
    expect(webhookRouteSrc).not.toMatch(/console\.(log|info|warn|error)\(/);
    expect(ordersLibSrc).not.toMatch(/console\.log\(/);

    // Migration 0022 checks
    const m22 = fs.readFileSync(
      path.join(process.cwd(), "supabase", "migrations", "0022_billing_orders_payos_promo.sql"),
      "utf8"
    );
    expect(m22).not.toContain("CREATE TABLE IF NOT EXISTS public.event_tier_prices");
    for (const tbl of [
      "promo_codes",
      "order_counters",
      "orders",
      "payments",
      "payment_webhook_events",
      "promo_redemptions",
      "subscriptions",
      "unmatched_payments",
      "system_email_logs",
    ]) {
      expect(m22).toContain(`CREATE TABLE IF NOT EXISTS public.${tbl}`);
    }
    expect(m22).toContain("payments_order_bank_ref_kind_key");
  });
});
