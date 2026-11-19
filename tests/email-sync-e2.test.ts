import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encryptSecret } from "@/lib/crypto/encryption";

const mockState = vi.hoisted(() => ({
  platformSettings: [] as Array<Record<string, any>>,
  emailSettings: [] as Array<Record<string, any>>,
  tenants: [] as Array<Record<string, any>>,
  users: [] as Array<Record<string, any>>,
  events: [] as Array<Record<string, any>>,
  eventDomains: [] as Array<Record<string, any>>,
  agencies: [] as Array<Record<string, any>>,
  attendeeTypes: [] as Array<Record<string, any>>,
  eventTimeSlots: [] as Array<Record<string, any>>,
  registrations: [] as Array<Record<string, any>>,
  registrationConsents: [] as Array<Record<string, any>>,
  emailLogs: [] as Array<Record<string, any>>,
  systemEmailLogs: [] as Array<Record<string, any>>,
  emailSuppressions: [] as Array<Record<string, any>>,
  jobs: [] as Array<Record<string, any>>,
  featureFlags: [] as Array<Record<string, any>>,
  tenantFeatureGrants: [] as Array<Record<string, any>>,
  orders: [] as Array<Record<string, any>>,
  subscriptions: [] as Array<Record<string, any>>,
  planCatalog: [] as Array<Record<string, any>>,
  eventTierPrices: [] as Array<Record<string, any>>,
  eventIntegrations: [] as Array<Record<string, any>>,
  auditLogs: [] as Array<Record<string, any>>,
  integrationDeliveries: [] as Array<Record<string, any>>,
  supportTickets: [] as Array<Record<string, any>>,
  dataSubjectRequests: [] as Array<Record<string, any>>,
  dataSnapshots: [] as Array<Record<string, any>>,
  loginHistory: [] as Array<Record<string, any>>,
  sentSmtpCalls: [] as Array<Record<string, any>>,
  smtpBehavior: null as null | ((opts: Record<string, any>) => Promise<{ messageId: string }>),
  smtpVerifyBehavior: null as null | ((cfg: Record<string, any>) => Promise<boolean>),
  adminCtx: {
    userId: "u-admin-1",
    tenantId: "t-1",
    role: "ADMIN",
    email: "admin1@vipcorp.vn",
    name: "Admin One",
  },
  superCtx: {
    userId: "u-super-1",
    tenantId: null as string | null,
    role: "SUPER_ADMIN",
    email: "super@picity.vn",
    name: "Super Admin",
  },
}));

vi.mock("@/lib/auth/context", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/context")>();
  return {
    ...actual,
    getAdminContext: vi.fn(async () => ({ ...mockState.adminCtx })),
    getSuperAdminContext: vi.fn(async () => ({ ...mockState.superCtx })),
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

vi.mock("@/lib/ticket/render-service", () => ({
  renderRegistrationInvitationCard: vi.fn(async () => ({
    buffer: Buffer.from("PNG_CARD_BYTES"),
    imageUrl: "https://cdn.picity.vn/cards/card.png",
  })),
}));

vi.mock("@/lib/saas/host", () => ({
  assertHostAllowsEvent: vi.fn(async () => ({ allowed: true, suspended: false })),
}));

vi.mock("@/lib/saas/domains", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/saas/domains")>();
  return {
    ...actual,
    getEffectiveEventDomainInfo: vi.fn(async () => ({
      activePrimaryDomainId: null,
      hostname: null,
      baseUrl: "https://checkin.picity.vn",
    })),
  };
});

vi.mock("node:dns", () => {
  const lookupFn = vi.fn(async (host: string) => [
    { address: host === "localhost" ? "127.0.0.1" : "93.184.216.34", family: 4 },
  ]);
  return {
    default: {
      promises: {
        lookup: lookupFn,
        resolveTxt: vi.fn(async () => []),
        resolveCname: vi.fn(async () => []),
        resolve4: vi.fn(async () => ["93.184.216.34"]),
      },
    },
    promises: {
      lookup: lookupFn,
      resolveTxt: vi.fn(async () => []),
      resolveCname: vi.fn(async () => []),
      resolve4: vi.fn(async () => ["93.184.216.34"]),
    },
  };
});

vi.mock("nodemailer", () => ({
  default: {
    createTransport: vi.fn((cfg: Record<string, any>) => ({
      sendMail: async (mailOpts: Record<string, any>) => {
        mockState.sentSmtpCalls.push({ cfg, mailOpts });
        if (mockState.smtpBehavior) {
          return await mockState.smtpBehavior(mailOpts);
        }
        return { messageId: `<smtp-${crypto.randomUUID()}@vipcorp.vn>` };
      },
      verify: async () => {
        if (mockState.smtpVerifyBehavior) {
          return await mockState.smtpVerifyBehavior(cfg);
        }
        return true;
      },
      close: () => {},
    })),
  },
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

  function flattenSqlText(node: any): string {
    if (!node || typeof node !== "object") return "";
    if (!Array.isArray(node.queryChunks)) return "";
    return node.queryChunks
      .map((c: any) => {
        if (Array.isArray(c?.value)) return c.value.join("");
        if (c && typeof c === "object" && typeof c.name === "string") return c.name;
        if (c && typeof c === "object" && "value" in c) return String(c.value);
        if (Array.isArray(c?.queryChunks)) return flattenSqlText(c);
        return "";
      })
      .join(" ");
  }

  function getTableStore(table: any): Array<Record<string, any>> {
    if (table === schema.platformSettings) return mockState.platformSettings;
    if (table === schema.emailSettings) return mockState.emailSettings;
    if (table === schema.tenants) return mockState.tenants;
    if (table === schema.users) return mockState.users;
    if (table === schema.events) return mockState.events;
    if (table === schema.eventDomains) return mockState.eventDomains;
    if (table === schema.agencies) return mockState.agencies;
    if (table === schema.attendeeTypes) return mockState.attendeeTypes;
    if (table === schema.eventTimeSlots) return mockState.eventTimeSlots;
    if (table === schema.registrations) return mockState.registrations;
    if (table === schema.registrationConsents) return mockState.registrationConsents;
    if (table === schema.emailLogs) return mockState.emailLogs;
    if (table === schema.systemEmailLogs) return mockState.systemEmailLogs;
    if (table === schema.emailSuppressions) return mockState.emailSuppressions;
    if (table === schema.jobs) return mockState.jobs;
    if (table === schema.featureFlags) return mockState.featureFlags;
    if (table === schema.tenantFeatureGrants) return mockState.tenantFeatureGrants;
    if (table === schema.orders) return mockState.orders;
    if (table === schema.subscriptions) return mockState.subscriptions;
    if (table === schema.planCatalog) return mockState.planCatalog;
    if (table === schema.eventTierPrices) return mockState.eventTierPrices;
    if (table === schema.eventIntegrations) return mockState.eventIntegrations;
    if (table === schema.auditLogs) return mockState.auditLogs;
    if (table === schema.integrationDeliveries) return mockState.integrationDeliveries;
    if (table === schema.supportTickets) return mockState.supportTickets;
    if (table === schema.dataSubjectRequests) return mockState.dataSubjectRequests;
    if (table === schema.dataSnapshots) return mockState.dataSnapshots;
    if (table === schema.loginHistory) return mockState.loginHistory;
    return [];
  }

  function matchCondition(cond: any, row: Record<string, any>): boolean {
    if (!cond || !Array.isArray(cond.queryChunks)) return true;
    const chunks = cond.queryChunks;
    const subChunks = chunks.filter((c: any) => Array.isArray(c?.queryChunks));
    if (subChunks.length > 0) {
      const topText = chunks
        .filter((c: any) => Array.isArray(c?.value))
        .flatMap((c: any) => c.value)
        .join(" ")
        .toLowerCase();
      if (topText.includes(" or ")) {
        return subChunks.some((sc: any) => matchCondition(sc, row));
      }
      return subChunks.every((sc: any) => matchCondition(sc, row));
    }

    const rawSqlTop = flattenSqlText(cond);
    if (rawSqlTop.includes("runAfter") && rawSqlTop.includes("NOW()")) {
      return String(row.runAfter || "") <= new Date(Date.now() + 10_000).toISOString();
    }
    if (rawSqlTop.includes("createdAt") && rawSqlTop.includes("INTERVAL '24 hours'")) {
      const cutoff = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      return String(row.createdAt || "") > cutoff;
    }
    if (rawSqlTop.includes("status") && rawSqlTop.includes("'QUEUED'") && rawSqlTop.includes("'FAILED'")) {
      return row.status === "QUEUED" || row.status === "FAILED";
    }

    const colChunk = chunks.find((c: any) => c && typeof c === "object" && typeof c.name === "string");
    if (!colChunk) {
      return true;
    }

    const rowVal = resolveColVal(row, colChunk);
    const strParts = chunks
      .filter((c: any) => Array.isArray(c?.value))
      .flatMap((c: any) => c.value.map((v: any) => String(v).toLowerCase()))
      .join(" ");

    if (strParts.includes("is null")) return rowVal === null || rowVal === undefined;
    if (strParts.includes("is not null")) return rowVal !== null && rowVal !== undefined;

    const valChunks = chunks.filter((c: any) => c !== colChunk && !Array.isArray(c?.value));
    if (/\bin\b/.test(strParts)) {
      const targetVals = valChunks.flatMap((vc: any) => {
        const v = vc && typeof vc === "object" && "value" in vc ? vc.value : vc;
        return Array.isArray(v)
          ? v.map((item: any) => (item && typeof item === "object" && "value" in item ? item.value : item))
          : [v];
      });
      return targetVals.includes(rowVal);
    }

    if (valChunks.length === 0) return true;
    const rawValChunk = valChunks[valChunks.length - 1];
    const targetVal =
      rawValChunk && typeof rawValChunk === "object" && "value" in rawValChunk
        ? rawValChunk.value
        : rawValChunk;

    if (strParts.includes(">=")) return rowVal != null && String(rowVal) >= String(targetVal ?? "");
    if (strParts.includes("<=")) return rowVal != null && String(rowVal) <= String(targetVal ?? "");
    if (strParts.includes("<>") || strParts.includes("!=")) return rowVal !== targetVal;
    if (strParts.includes(">")) return rowVal != null && String(rowVal) > String(targetVal ?? "");
    if (strParts.includes("<")) return rowVal != null && String(rowVal) < String(targetVal ?? "");
    if (strParts.includes("ilike")) {
      const clean = String(targetVal ?? "").replace(/^%|%$/g, "").toLowerCase();
      return String(rowVal ?? "").toLowerCase() === clean || String(rowVal ?? "").toLowerCase().includes(clean);
    }
    if (strParts.includes("=")) return rowVal === targetVal;
    return true;
  }

  function projectRow(row: Record<string, any>, selectShape?: Record<string, any>): Record<string, any> {
    if (!selectShape) return { ...row };
    const out: Record<string, any> = {};
    for (const [alias, spec] of Object.entries(selectShape)) {
      if (spec && typeof spec === "object" && typeof spec.name === "string") {
        out[alias] = resolveColVal(row, spec);
      } else if (spec && typeof spec === "object") {
        out[alias] = alias in row ? row[alias] : undefined;
      }
    }
    return out;
  }

  function applyOrderSpecs(rows: Array<Record<string, any>>, orderSpecs: any[]) {
    if (!orderSpecs || orderSpecs.length === 0) return rows;
    return rows.slice().sort((a, b) => {
      for (const spec of orderSpecs) {
        const sqlText = flattenSqlText(spec);
        const colChunk = spec?.queryChunks?.find(
          (c: any) => c && typeof c === "object" && typeof c.name === "string"
        );
        if (!colChunk) continue;
        const isDesc = /\bdesc\b/i.test(sqlText);
        const av = resolveColVal(a, colChunk);
        const bv = resolveColVal(b, colChunk);
        let cmp = 0;
        if (typeof av === "number" || typeof bv === "number") {
          cmp = Number(av ?? 0) - Number(bv ?? 0);
        } else {
          cmp = String(av ?? "").localeCompare(String(bv ?? ""));
        }
        if (cmp !== 0) return isDesc ? -cmp : cmp;
      }
      return 0;
    });
  }

  function evaluateAggregates(
    rows: Array<Record<string, any>>,
    selectShape: Record<string, any>
  ): Record<string, any> {
    const out: Record<string, any> = {};
    for (const [key, spec] of Object.entries(selectShape)) {
      const sqlStr = flattenSqlText(spec);
      if (spec && typeof spec === "object" && typeof (spec as any).name === "string") {
        out[key] = rows[0] ? resolveColVal(rows[0], spec) : null;
        continue;
      }
      const chunks: any[] = Array.isArray((spec as any)?.queryChunks) ? (spec as any).queryChunks : [];
      const paramChunk = chunks.find(
        (c: any) => c && typeof c === "object" && "value" in c && !Array.isArray(c.value)
      );
      const timeCutoff = paramChunk ? String(paramChunk.value) : null;

      if (/filter\s*\(/i.test(sqlStr)) {
        const matched = rows.filter((r) => {
          if (/status\s*=\s*'SENT'/i.test(sqlStr) && r.status !== "SENT") return false;
          if (/status\s*=\s*'FAILED'/i.test(sqlStr) && r.status !== "FAILED") return false;
          if (/status\s*=\s*'BOUNCED'/i.test(sqlStr) && r.status !== "BOUNCED") return false;
          if (/status\s*=\s*'UNKNOWN'/i.test(sqlStr) && r.status !== "UNKNOWN") return false;
          if (/status\s*=\s*'QUEUED'/i.test(sqlStr) && r.status !== "QUEUED") return false;
          if (/status\s*=\s*'RUNNING'/i.test(sqlStr) && r.status !== "RUNNING") return false;
          if (/status\s*=\s*'SUCCEEDED'/i.test(sqlStr) && r.status !== "SUCCEEDED") return false;
          if (/kind\s*=\s*'CRITICAL'/i.test(sqlStr) && r.kind !== "CRITICAL") return false;
          if (/kind\s*=\s*'NOTICE'/i.test(sqlStr) && r.kind !== "NOTICE") return false;
          if (/invitationImageUrl/i.test(sqlStr) && r.invitationImageUrl == null) return false;
          if (timeCutoff && /createdAt\s*>=/i.test(sqlStr) && String(r.createdAt || "") < timeCutoff) {
            return false;
          }
          if (timeCutoff && /updatedAt\s*>=/i.test(sqlStr) && String(r.updatedAt || "") < timeCutoff) {
            return false;
          }
          if (timeCutoff && /runAfter\s*</i.test(sqlStr) && String(r.runAfter || "") >= timeCutoff) {
            return false;
          }
          return true;
        });
        out[key] = matched.length;
      } else if (/count\s*\(/i.test(sqlStr) || key === "count" || key === "cnt" || key === "total") {
        out[key] = rows.length;
      }
    }
    return out;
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
    let orderSpecs: any[] = [];
    let groupCol: any = null;
    let limitCount: number | null = null;
    let offsetCount = 0;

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
      orderBy(...specs: any[]) {
        orderSpecs = specs;
        return qb;
      },
      groupBy(col: any) {
        groupCol = col;
        return qb;
      },
      for() {
        return qb;
      },
      limit(n: number) {
        limitCount = n;
        return qb;
      },
      offset(n: number) {
        offsetCount = n;
        return qb;
      },
      then(resolve: (val: any) => void) {
        let rows = getTableStore(table).slice();
        if (whereCond) rows = rows.filter((r) => matchCondition(whereCond, r));

        if (groupCol && selectShape) {
          const buckets = new Map<any, Array<Record<string, any>>>();
          for (const r of rows) {
            const gVal = resolveColVal(r, groupCol);
            const arr = buckets.get(gVal) || [];
            arr.push(r);
            buckets.set(gVal, arr);
          }
          const grouped = Array.from(buckets.values()).map((bucketRows) =>
            evaluateAggregates(bucketRows, selectShape)
          );
          resolve(grouped);
          return;
        }

        const isAggregate =
          selectShape &&
          Object.entries(selectShape).some(([k, v]) => {
            const sqlStr = flattenSqlText(v);
            return k === "count" || k === "cnt" || k === "total" || /count\s*\(/i.test(sqlStr);
          });

        if (isAggregate && selectShape) {
          resolve([evaluateAggregates(rows, selectShape)]);
          return;
        }

        if (orderSpecs.length > 0) {
          rows = applyOrderSpecs(rows, orderSpecs);
        }
        if (offsetCount > 0) rows = rows.slice(offsetCount);
        if (limitCount !== null) rows = rows.slice(0, limitCount);

        // Handle joined shapes (`{ reg: schema.registrations, agencyName: ... }` in listEventRegistrations)
        if (selectShape && "reg" in selectShape && table === schema.registrations) {
          resolve(
            rows.map((reg) => ({
              reg,
              agencyName: mockState.agencies.find((a) => a.id === reg.agencyId)?.name || "Khách mời",
              attendeeTypeName:
                mockState.attendeeTypes.find((at) => at.id === reg.attendeeTypeId)?.name || "Khách",
              attendeeTypeColorHex: "#0A2969",
              timeSlotLabel: null,
            }))
          );
          return;
        }

        resolve(selectShape ? rows.map((r) => projectRow(r, selectShape)) : rows);
      },
    };
    return attachPromiseMethods(qb);
  }

  function makeInsertBuilder(table: any) {
    let valuesList: Array<Record<string, any>> = [];
    let onConflictAction: ((row: Record<string, any>) => Record<string, any>) | null = null;
    let conflictMode: "error" | "nothing" | "update" = "error";
    let conflictTargetCol: string | null = null;

    const ib: any = {
      values(v: Record<string, any> | Array<Record<string, any>>) {
        valuesList = Array.isArray(v) ? v : [v];
        return ib;
      },
      onConflictDoUpdate(opts: { target: any; set: Record<string, any> }) {
        conflictMode = "update";
        conflictTargetCol = opts?.target?.name || null;
        onConflictAction = (existing) => ({ ...existing, ...opts.set });
        return ib;
      },
      onConflictDoNothing() {
        conflictMode = "nothing";
        return ib;
      },
      returning() {
        return ib;
      },
      then(resolve: (val: any) => void) {
        const store = getTableStore(table);
        const inserted: Array<Record<string, any>> = [];
        for (const v of valuesList) {
          const row: Record<string, any> = {
            id: v.id || crypto.randomUUID(),
            createdAt: v.createdAt || new Date().toISOString(),
            updatedAt: v.updatedAt || new Date().toISOString(),
            ...v,
          };

          if (table === schema.jobs && row.priority === undefined) row.priority = 0;

          if (conflictMode === "nothing" && table === schema.jobs && row.dedupeKey) {
            if (store.some((r) => r.dedupeKey === row.dedupeKey)) {
              continue;
            }
          }

          if (conflictMode === "update" && onConflictAction && conflictTargetCol) {
            const camelTarget = snakeToCamel(conflictTargetCol);
            const idx = store.findIndex(
              (r) =>
                r[conflictTargetCol!] === row[conflictTargetCol!] || r[camelTarget] === row[camelTarget]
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
      returning() {
        return delb;
      },
      then(resolve: (val: any) => void) {
        const store = getTableStore(table);
        const deleted: Array<Record<string, any>> = [];
        for (let i = store.length - 1; i >= 0; i--) {
          if (!whereCond || matchCondition(whereCond, store[i])) {
            deleted.push(store[i]);
            store.splice(i, 1);
          }
        }
        resolve(deleted);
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

import {
  getVnNextDayStartIso,
  probeDegradedTenantEmailConfigs,
  sendRegistrationEmail,
} from "@/lib/email/service";
import { checkEmailSuppressed } from "@/lib/email/suppressions";
import { createUnsubscribeToken, verifyUnsubscribeToken } from "@/lib/email/unsubscribe";
import { sanitizeEmailTemplateHtml, validateSenderDisplayName } from "@/lib/email/sanitizer";
import { enqueueJob } from "@/lib/jobs/queue";
import {
  JOB_PRIORITY_EVENT,
  JOB_PRIORITY_SYSTEM_CRITICAL,
  JOB_PRIORITY_SYSTEM_NOTICE,
} from "@/lib/jobs/priorities";
import { processNextJobs } from "@/lib/jobs/worker";
import { can } from "@/lib/billing/can";
import { createFeatureGrant, revokeFeatureGrant } from "@/lib/super/billing";
import { enqueueSystemBillingEmail, processSystemBillingJob } from "@/lib/billing/system-email";
import { invalidateSystemSettingsCache } from "@/lib/super/system-settings";
import { getTenantEmailSettings, updateTenantEmailSettings } from "@/lib/admin/email-settings";
import { listEventRegistrations, resendRegistrationEmail } from "@/lib/admin/registrations";
import { getSuperOpsSnapshot } from "@/lib/super/ops";
import { evaluateProactiveAlerts } from "@/lib/super/proactive-alerts";
import { POST as webhookEmailEventsPost } from "@/app/api/webhooks/email-events/route";
import { POST as publicUnsubscribePost } from "@/app/api/public/email-unsubscribe/route";
import { POST as publicTicketResendPost } from "@/app/api/public/tickets/[ticketCode]/send-email/route";
import { POST as adminSendRemindersPost } from "@/app/api/admin/events/[id]/send-reminders/route";
import { GET as superOpsGet, POST as superOpsPost } from "@/app/api/super/ops/route";

const TEST_WEBHOOK_SECRET = "test-webhook-secret-9988";

function seedCoreTenantEvent(opts?: {
  plan?: "FREE" | "STANDARD" | "PREMIUM";
  billingStatus?: "FREE" | "TRIAL" | "ACTIVE";
  fallbackToSystem?: boolean;
  customStatus?: "OFF" | "UNVERIFIED" | "ACTIVE" | "DEGRADED";
  withCustomSmtp?: boolean;
}) {
  const plan = opts?.plan ?? "STANDARD";
  const billingStatus = opts?.billingStatus ?? "ACTIVE";
  const tenantId = "t-1";
  const eventId = "e-1";
  const regId = "reg-1";

  mockState.tenants.push({
    id: tenantId,
    name: "VIP Corp",
    slug: "vipcorp",
    status: "ACTIVE",
    plan,
    planKey: plan,
    billingStatus,
    contactPhone: "0909123456",
    allowCustomDomains: true,
    featureFlags: {
      customDomainsEnabled: true,
      customEmailServerEnabled: true,
      bulkRemindersEnabled: true,
      integrationsEnabled: true,
      emailSendingEnabled: true,
    },
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
  });

  mockState.users.push({
    id: "u-admin-1",
    tenantId,
    role: "ADMIN",
    email: "admin1@vipcorp.vn",
    name: "Admin One",
    status: "ACTIVE",
    isActive: true,
  });

  mockState.events.push({
    id: eventId,
    tenantId,
    name: "VIP Gala 2026",
    slug: "vip-gala-2026",
    location: "TP. Hồ Chí Minh",
    startsAt: "2026-12-20T18:00:00.000Z",
    endsAt: "2026-12-20T22:00:00.000Z",
    status: "OPEN",
    landingConfig: { hotline: "19001234" },
  });

  mockState.agencies.push({ id: "ag-1", tenantId, eventId, name: "Khối Kinh Doanh" });
  mockState.attendeeTypes.push({ id: "at-1", tenantId, eventId, name: "Khách VIP" });

  mockState.registrations.push({
    id: regId,
    tenantId,
    eventId,
    agencyId: "ag-1",
    attendeeTypeId: "at-1",
    fullName: "Nguyễn Văn An",
    phone: "0901234567",
    email: "guest@vipguest.vn",
    ticketCode: "TCK1001",
    ticketSignature: "sig-1001",
    status: "REGISTERED",
    registrationSource: "PUBLIC",
    plannedGuestCount: 0,
    createdAt: "2026-11-18T10:00:00.000Z",
  });

  if (opts?.withCustomSmtp !== false) {
    mockState.emailSettings.push({
      id: "es-1",
      tenantId,
      scope: "TENANT",
      providerType: "SMTP",
      fromName: "Ban Tổ Chức VIP",
      fromEmail: "invite@vipcorp.vn",
      replyTo: "concierge@vipcorp.vn",
      smtpHost: "smtp.vipcorp.vn",
      smtpPort: 587,
      smtpUser: "invite@vipcorp.vn",
      smtpPassEncrypted: encryptSecret("secret-smtp-pass"),
      customEmailStatus: opts?.customStatus ?? "ACTIVE",
      customEmailFailStreak: 0,
      fallbackToSystem: opts?.fallbackToSystem ?? true,
      invitationSubject: "Thiệp mời: {{eventName}}",
      invitationBodyHtml: "<p>Mời {{fullName}}</p>",
      reminderSubject: "Nhắc lịch: {{eventName}}",
      reminderBodyHtml: "<p>Nhắc {{fullName}}</p>",
      thankYouSubject: "Cảm ơn: {{eventName}}",
      thankYouBodyHtml: "<p>Cảm ơn {{fullName}}</p>",
    });
  }
}

describe("Gói E2: Dự phòng Email, Hạn mức Động, Suppression, Chống Giả mạo & Nhóm 6 Hợp nhất", () => {
  const savedEnv = { ...process.env };

  beforeEach(() => {
    for (const [k, v] of Object.entries(mockState)) {
      if (Array.isArray(v)) (mockState as any)[k] = [];
    }
    mockState.smtpBehavior = null;
    mockState.smtpVerifyBehavior = null;
    mockState.adminCtx = {
      userId: "u-admin-1",
      tenantId: "t-1",
      role: "ADMIN",
      email: "admin1@vipcorp.vn",
      name: "Admin One",
    };

    delete process.env.EMAIL_FALLBACK_SMTP_HOST;
    delete process.env.EMAIL_FALLBACK_SMTP_USER;
    delete process.env.EMAIL_FALLBACK_SMTP_PASS;
    delete process.env.EMAIL_FALLBACK_API_KEY;
    delete process.env.EMAIL_EVENT_FALLBACK_PROVIDER;
    delete process.env.EMAIL_EVENT_FALLBACK_SMTP_HOST;
    delete process.env.EMAIL_EVENT_FALLBACK_SMTP_USER;
    delete process.env.EMAIL_EVENT_FALLBACK_SMTP_PASS;
    delete process.env.EMAIL_EVENT_FALLBACK_API_KEY;
    process.env.EMAIL_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
    process.env.EMAIL_RUN_SMTP_IN_TESTS = "1";
    process.env.EMAIL_FALLBACK_PROVIDER = "MOCK";
    process.env.EMAIL_PROVIDER = "MOCK";
    process.env.EMAIL_FALLBACK_FROM_EMAIL = "system-critical@picity.vn";
    process.env.EMAIL_FALLBACK_FROM_NAME = "Picity Hệ Thống";
    process.env.EMAIL_FROM_EMAIL = "system-critical@picity.vn";
    process.env.EMAIL_FROM_NAME = "Picity Hệ Thống";
    process.env.EMAIL_EVENT_FALLBACK_FROM_EMAIL = "events-default@picity.vn";
    process.env.EMAIL_EVENT_FALLBACK_FROM_NAME = "Picity Sự Kiện";
    process.env.EMAIL_EVENT_FALLBACK_REPLY_TO = "hotro@picity.vn";
    invalidateSystemSettingsCache();
  });

  afterEach(() => {
    process.env = { ...savedEnv };
  });

  afterEach(() => {
    delete process.env.EMAIL_RUN_SMTP_IN_TESTS;
    invalidateSystemSettingsCache();
    vi.restoreAllMocks();
  });

  it("E-11: Fallback 1 lần sang EVENT_DEFAULT khi máy chủ riêng gặp lỗi từ chối, giữ Reply-To tenant và báo Admin", async () => {
    seedCoreTenantEvent({ customStatus: "ACTIVE", fallbackToSystem: true });

    mockState.smtpBehavior = async () => {
      const err: any = new Error("535 5.7.8 Authentication credentials invalid");
      err.code = "EAUTH";
      err.responseCode = 535;
      throw err;
    };

    const res = await sendRegistrationEmail({
      registrationId: "reg-1",
      type: "INVITATION",
      sentBy: "SYSTEM",
    });

    expect(res.success).toBe(true);
    expect(res.route).toBe("FALLBACK");
    expect(res.fallbackReason).toBe("CUSTOM_ERROR:AUTH_REJECTED");

    // Primary SMTP attempted once with tenant custom server
    expect(mockState.sentSmtpCalls).toHaveLength(1);
    expect(mockState.sentSmtpCalls[0].mailOpts.from).toContain("invite@vipcorp.vn");

    // email_logs recorded SENT on FALLBACK
    expect(mockState.emailLogs).toHaveLength(1);
    expect(mockState.emailLogs[0].status).toBe("SENT");
    expect(mockState.emailLogs[0].route).toBe("FALLBACK");
    expect(mockState.emailLogs[0].fromDomain).toBe("picity.vn");

    // Admin notified once in system_email_logs (CUSTOM_EMAIL_FALLBACK_USED)
    const fallbackNotice = mockState.systemEmailLogs.find(
      (s) => s.template === "CUSTOM_EMAIL_FALLBACK_USED"
    );
    expect(fallbackNotice).toBeDefined();
    expect(fallbackNotice?.kind).toBe("NOTICE");
    expect(fallbackNotice?.toEmail).toBe("admin1@vipcorp.vn");
  });

  it("E-12: Timeout trên mail riêng -> UNKNOWN, retry 1 lần CÙNG route & emailLogId (không fallback); lần 2 vẫn timeout -> giữ UNKNOWN & báo Admin", async () => {
    seedCoreTenantEvent({ customStatus: "ACTIVE", fallbackToSystem: true });

    mockState.smtpBehavior = async () => {
      const err: any = new Error("Connection timeout");
      err.code = "ETIMEDOUT";
      throw err;
    };

    const enq = await enqueueJob({
      tenantId: "t-1",
      type: "SEND_EMAIL",
      priority: JOB_PRIORITY_EVENT,
      payload: { registrationId: "reg-1", type: "INVITATION", sentBy: "SYSTEM" },
    });

    // Attempt 1: hits timeout -> UNKNOWN + job requeued on same emailLogId
    const pass1 = await processNextJobs(5, "t-1");
    expect(pass1.processed).toBe(1);
    expect(pass1.results[0].status).toBe("RETRYING");

    expect(mockState.emailLogs).toHaveLength(1);
    const firstLogId = mockState.emailLogs[0].id;
    expect(mockState.emailLogs[0].status).toBe("UNKNOWN");
    expect(mockState.emailLogs[0].route).toBe("TENANT");
    expect(mockState.jobs[0].status).toBe("QUEUED");
    expect(mockState.jobs[0].payload.isUnknownRetry).toBe(true);
    expect(mockState.jobs[0].payload.emailLogId).toBe(firstLogId);

    // Move runAfter to past to trigger the 1x same-route retry
    mockState.jobs[0].runAfter = new Date(Date.now() - 5000).toISOString();
    const pass2 = await processNextJobs(5, "t-1");
    expect(pass2.processed).toBe(1);
    expect(pass2.results[0].status).toBe("FAILED");

    // Still ONLY 1 email_logs row (never duplicated, never fell back to SYSTEM/FALLBACK)
    expect(mockState.emailLogs).toHaveLength(1);
    expect(mockState.emailLogs[0].id).toBe(firstLogId);
    expect(mockState.emailLogs[0].status).toBe("UNKNOWN");
    expect(mockState.emailLogs[0].route).toBe("TENANT");
    expect(mockState.jobs[0].status).toBe("FAILED");

    const unknownNotice = mockState.systemEmailLogs.find(
      (s) => s.template === "CUSTOM_EMAIL_TIMEOUT_UNKNOWN"
    );
    expect(unknownNotice).toBeDefined();
  });

  it("E-13: 3 lỗi liên tiếp -> DEGRADED + báo Admin; cron probeDegradedTenantEmailConfigs phục hồi ACTIVE khi SMTP khoẻ (không gửi thư thật)", async () => {
    seedCoreTenantEvent({ customStatus: "ACTIVE", fallbackToSystem: true });

    mockState.smtpBehavior = async () => {
      const err: any = new Error("Connection refused");
      err.code = "ECONNREFUSED";
      throw err;
    };

    // 3 consecutive definite failures hit default degradedFailStreakThreshold (3)
    for (let i = 0; i < 3; i++) {
      // Vary recipient slightly to avoid per-recipient daily cap interfering
      mockState.registrations[0].email = `guest${i}@vipguest.vn`;
      await sendRegistrationEmail({
        registrationId: "reg-1",
        type: "INVITATION",
        sentBy: "ADMIN",
      });
    }

    expect(mockState.emailSettings[0].customEmailStatus).toBe("DEGRADED");
    expect(mockState.emailSettings[0].customEmailFailStreak).toBe(3);
    expect(
      mockState.systemEmailLogs.some((s) => s.template === "CUSTOM_EMAIL_DEGRADED")
    ).toBe(true);

    // While DEGRADED, next send routes directly to SYSTEM without touching broken tenant SMTP
    const smtpCallsBeforeDegradedSend = mockState.sentSmtpCalls.length;
    mockState.registrations[0].email = "guest-after@vipguest.vn";
    const duringDegraded = await sendRegistrationEmail({
      registrationId: "reg-1",
      type: "INVITATION",
      sentBy: "ADMIN",
    });
    expect(duringDegraded.success).toBe(true);
    expect(duringDegraded.route).toBe("SYSTEM");
    expect(duringDegraded.fallbackReason).toBe("CUSTOM_EMAIL_DEGRADED");
    expect(mockState.sentSmtpCalls.length).toBe(smtpCallsBeforeDegradedSend);

    // 15-min probe recovers DEGRADED -> ACTIVE via verify() WITHOUT sendMail()
    let verifyCalled = 0;
    mockState.smtpVerifyBehavior = async () => {
      verifyCalled += 1;
      return true;
    };
    const probeRes = await probeDegradedTenantEmailConfigs();
    expect(probeRes).toEqual({ probed: 1, recovered: 1, stillDegraded: 0 });
    expect(verifyCalled).toBe(1);
    expect(mockState.sentSmtpCalls.length).toBe(smtpCallsBeforeDegradedSend);
    expect(mockState.emailSettings[0].customEmailStatus).toBe("ACTIVE");
    expect(mockState.emailSettings[0].customEmailFailStreak).toBe(0);
  });

  it("E-14: Tắt fallbackToSystem = false -> giữ thư QUEUED và TUYỆT ĐỐI không gửi qua hạ tầng hệ thống", async () => {
    seedCoreTenantEvent({ customStatus: "ACTIVE", fallbackToSystem: false });

    mockState.smtpBehavior = async () => {
      const err: any = new Error("550 Relay denied");
      err.responseCode = 550;
      throw err;
    };

    await enqueueJob({
      tenantId: "t-1",
      type: "SEND_EMAIL",
      priority: JOB_PRIORITY_EVENT,
      payload: { registrationId: "reg-1", type: "INVITATION", sentBy: "ADMIN" },
    });

    const jobRun = await processNextJobs(5, "t-1");
    expect(jobRun.results[0].status).toBe("RETRYING");
    expect(mockState.jobs[0].status).toBe("QUEUED");
    expect(mockState.jobs[0].lastError).toBe("EMAIL_CUSTOM_PENDING_NO_FALLBACK");

    expect(mockState.emailLogs).toHaveLength(1);
    expect(mockState.emailLogs[0].status).toBe("QUEUED");
    expect(mockState.emailLogs[0].route).toBe("TENANT");
    expect(mockState.emailLogs[0].fallbackReason).toBe("FALLBACK_DISABLED_BY_TENANT");

    // Admin settings exposes queued count for banner display
    const settingsView = await getTenantEmailSettings("t-1");
    expect(settingsView.queuedFallbackPendingCount).toBe(1);
  });

  it("E-15 & E-23: Hạn mức EVENT động theo gói trong Super Admin, banner báo thư chờ + trần 3 thư/người nhận/sự kiện/ngày", async () => {
    seedCoreTenantEvent({
      plan: "FREE",
      billingStatus: "FREE",
      withCustomSmtp: false,
    });

    // Dynamic Super Admin config: FREE daily event quota = 2, recipient cap = 3
    mockState.platformSettings.push({
      id: "ps-default",
      key: "default",
      defaultPlan: "STANDARD",
      allowNewTenantCustomDomains: true,
      operationalDefaults: {
        emailPolicy: {
          eventDailyQuotaEnabled: true,
          eventDailyQuotasByPlan: { FREE: 10, TRIAL: 5, SINGLE: 100, STANDARD: 1500, PREMIUM: 5000, INTERNAL: 10000 },
          maxEventEmailsPerRecipientPerDay: 3,
        },
      },
    });
    invalidateSystemSettingsCache();

    // Verify recipient daily cap (3) cleanly first
    for (let i = 0; i < 3; i++) {
      // Mixed-case email must still count against same recipient cap
      mockState.registrations[0].email = i === 1 ? "Guest@VipGuest.VN" : "guest@vipguest.vn";
      const r = await sendRegistrationEmail({
        registrationId: "reg-1",
        type: "INVITATION",
        sentBy: "USER_SELF",
      });
      expect(r.success).toBe(true);
    }

    // 4th email same day to same recipient -> 429 RECIPIENT_DAILY_LIMIT (E-23)
    const fourthPublicRes = await publicTicketResendPost(
      new NextRequest("https://checkin.picity.vn/api/public/tickets/TCK1001/send-email", {
        method: "POST",
      }),
      { params: Promise.resolve({ ticketCode: "TCK1001" }) }
    );
    expect(fourthPublicRes.status).toBe(429);
    const fourthBody = await fourthPublicRes.json();
    expect(fourthBody.error.code).toBe("RECIPIENT_DAILY_LIMIT");

    // Now lower dynamic FREE plan quota to 2 -> 3 existing SENT logs already exceed 2 -> defer to next VN day (E-15)
    mockState.platformSettings[0].operationalDefaults.emailPolicy.eventDailyQuotasByPlan.FREE = 2;
    invalidateSystemSettingsCache();
    mockState.registrations[0].email = "another-guest@vipguest.vn";

    await enqueueJob({
      tenantId: "t-1",
      type: "SEND_EMAIL",
      priority: JOB_PRIORITY_EVENT,
      payload: { registrationId: "reg-1", type: "INVITATION", sentBy: "ADMIN" },
    });

    const deferredRun = await processNextJobs(5, "t-1");
    expect(deferredRun.results[0].status).toBe("RETRYING");
    expect(mockState.jobs[0].status).toBe("QUEUED");
    expect(mockState.jobs[0].lastError).toBe("EVENT_DAILY_QUOTA_DEFERRED");
    expect(mockState.jobs[0].runAfter).toBe(getVnNextDayStartIso());

    const settingsView = await getTenantEmailSettings("t-1");
    expect(settingsView.quotaDeferredCount).toBe(1);
    expect(settingsView.dailyEventQuotaLimit).toBe(2);
    expect(settingsView.dailyEventQuotaUsed).toBe(3);

    const adminEmailUiSrc = fs.readFileSync(
      path.join(process.cwd(), "app", "admin", "settings", "email", "page.tsx"),
      "utf8"
    );
    expect(adminEmailUiSrc).toContain("thư chờ — nâng cấp hoặc dùng email riêng để gửi ngay");

    // When Super Admin disables eventDailyQuotaEnabled dynamically -> deferred email sends immediately
    mockState.platformSettings[0].operationalDefaults.emailPolicy.eventDailyQuotaEnabled = false;
    invalidateSystemSettingsCache();
    const resendAfterToggle = await resendRegistrationEmail({
      tenantId: "t-1",
      actorUserId: "u-admin-1",
      registrationId: "reg-1",
      type: "INVITATION",
    });
    expect(resendAfterToggle.success).toBe(true);
  });

  it("E-16 & E-17: Priority hàng đợi SYSTEM_CRITICAL (100) > SYSTEM_NOTICE (50) > EVENT (0) và SYSTEM_CRITICAL retry nhanh 20s", async () => {
    seedCoreTenantEvent({ withCustomSmtp: false });
    mockState.orders.push({
      id: "ord-n",
      tenantId: "t-1",
      orderDisplayCode: "PICITY-20261119-0002",
      kind: "SUBSCRIPTION",
      plan: "STANDARD",
      cycle: "MONTHLY",
      amountVnd: 49000,
      status: "PAID",
    });

    // Enqueue EVENT earliest, then SYSTEM_NOTICE, then SYSTEM_CRITICAL latest
    await enqueueJob({
      tenantId: "t-1",
      type: "SEND_EMAIL",
      priority: JOB_PRIORITY_EVENT,
      payload: { registrationId: "reg-1", type: "INVITATION", sentBy: "SYSTEM" },
    });
    await enqueueJob({
      tenantId: "t-1",
      type: "SEND_EMAIL",
      priority: JOB_PRIORITY_SYSTEM_NOTICE,
      dedupeKey: "notice-1",
      payload: {
        scope: "SYSTEM",
        template: "TRIAL_REMINDER_4D",
        tenantId: "t-1",
        orderId: "ord-n",
        toEmail: "admin1@vipcorp.vn",
        idempotencyKey: "notice-1",
      },
    });
    await enqueueSystemBillingEmail({
      scope: "SYSTEM",
      template: "PAYMENT_RECEIPT",
      tenantId: "t-1",
      orderId: "ord-crit",
      toEmail: "admin1@vipcorp.vn",
      idempotencyKey: "crit-1",
    });

    // Claim batchSize=1 one by one -> MUST run CRITICAL (100) first, then NOTICE (50), then EVENT (0)
    const step1 = await processNextJobs(1, "t-1");
    expect(step1.results[0].error || "").toContain("Order or tenant not found"); // PAYMENT_RECEIPT job claimed 1st!
    const critJob = mockState.jobs.find((j) => j.dedupeKey === "crit-1");
    expect(critJob?.priority).toBe(JOB_PRIORITY_SYSTEM_CRITICAL);
    expect(critJob?.status).toBe("QUEUED");
    expect(critJob?.attempts).toBe(1);

    // E-17: verify fast ~20s retry backoff on SYSTEM_CRITICAL (under 25s from now)
    const delayMs = new Date(critJob!.runAfter).getTime() - Date.now();
    expect(delayMs).toBeGreaterThan(10_000);
    expect(delayMs).toBeLessThanOrEqual(25_000);

    // Notice (50) claimed 2nd, Event (0) claimed 3rd (ignoring queued critJob because its runAfter is +20s in future)
    const step2 = await processNextJobs(1, "t-1");
    expect(step2.results[0]).toMatchObject({ status: "SUCCEEDED", error: undefined });
    expect(mockState.jobs.find((j) => j.dedupeKey === "notice-1")?.status).toBe("SUCCEEDED");

    const step3 = await processNextJobs(1, "t-1");
    expect(step3.results[0].status).toBe("SUCCEEDED");
    expect(mockState.emailLogs[0].status).toBe("SENT");
  });

  it("E-18: Webhook Bounce yêu cầu chữ ký (401 fail-closed), cập nhật BOUNCED ở cả 2 bảng, chặn resend 422 & hiển thị badge", async () => {
    seedCoreTenantEvent({ withCustomSmtp: false });

    mockState.emailLogs.push({
      id: "log-ev-1",
      tenantId: "t-1",
      registrationId: "reg-1",
      eventId: "e-1",
      type: "INVITATION",
      toEmail: "guest@vipguest.vn",
      subject: "Mời VIP",
      status: "SENT",
      providerMessageId: "msg-brevo-123",
      createdAt: "2026-11-18T10:00:00.000Z",
    });
    mockState.systemEmailLogs.push({
      id: "log-sys-1",
      scope: "SYSTEM",
      kind: "CRITICAL",
      route: "SYSTEM",
      tenantId: "t-1",
      template: "PAYMENT_RECEIPT",
      toEmail: "guest@vipguest.vn",
      status: "SENT",
      providerMessageId: "msg-sys-456",
      idempotencyKey: "sys-1",
      createdAt: "2026-11-18T10:00:00.000Z",
    });

    // Missing secret -> 401
    const unauth = await webhookEmailEventsPost(
      new NextRequest("https://checkin.picity.vn/api/webhooks/email-events", {
        method: "POST",
        body: JSON.stringify({ event: "hard_bounce", email: "guest@vipguest.vn" }),
      })
    );
    expect(unauth.status).toBe(401);

    // Valid HMAC signature + mixed Brevo hard_bounce + SES bounce for system log + soft bounce ignored
    const payloadStr = JSON.stringify([
      {
        event: "hard_bounce",
        email: "guest@vipguest.vn",
        "message-id": "msg-brevo-123",
        reason: "550 5.1.1 User Unknown",
      },
      {
        notificationType: "Bounce",
        bounce: {
          bounceType: "Permanent",
          bouncedRecipients: [{ emailAddress: "guest@vipguest.vn" }],
        },
        mail: { messageId: "msg-sys-456" },
      },
      {
        event: "soft_bounce",
        email: "soft@vipguest.vn",
      },
    ]);
    const sigHex = crypto
      .createHmac("sha256", TEST_WEBHOOK_SECRET)
      .update(payloadStr, "utf8")
      .digest("hex");

    const okWebhook = await webhookEmailEventsPost(
      new NextRequest("https://checkin.picity.vn/api/webhooks/email-events", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-webhook-signature": `sha256=${sigHex}`,
        },
        body: payloadStr,
      })
    );
    expect(okWebhook.status).toBe(200);
    const whJson = await okWebhook.json();
    expect(whJson.updatedEmailLogs).toBeGreaterThanOrEqual(1);
    expect(whJson.updatedSystemLogs).toBeGreaterThanOrEqual(1);

    expect(mockState.emailLogs[0].status).toBe("BOUNCED");
    expect(mockState.systemEmailLogs[0].status).toBe("BOUNCED");
    expect(
      mockState.emailSuppressions.some(
        (s) => s.emailNormalized === "guest@vipguest.vn" && s.reason === "HARD_BOUNCE"
      )
    ).toBe(true);
    // Soft bounce must NOT be added to suppressions
    expect(
      mockState.emailSuppressions.some((s) => s.emailNormalized === "soft@vipguest.vn")
    ).toBe(false);

    // Public resend returns 422 EMAIL_SUPPRESSED
    const pubBlocked = await publicTicketResendPost(
      new NextRequest("https://checkin.picity.vn/api/public/tickets/TCK1001/send-email", {
        method: "POST",
      }),
      { params: Promise.resolve({ ticketCode: "TCK1001" }) }
    );
    expect(pubBlocked.status).toBe(422);
    expect((await pubBlocked.json()).error.code).toBe("EMAIL_SUPPRESSED");

    // Admin resend throws 422 EMAIL_SUPPRESSED
    await expect(
      resendRegistrationEmail({
        tenantId: "t-1",
        actorUserId: "u-admin-1",
        registrationId: "reg-1",
        type: "INVITATION",
      })
    ).rejects.toMatchObject({ statusCode: 422, code: "EMAIL_SUPPRESSED" });

    // Bulk send reminders skips suppressed registration
    const bulkRes = await adminSendRemindersPost(
      new NextRequest("https://checkin.picity.vn/api/admin/events/e-1/send-reminders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "REMINDER" }),
      }),
      { params: Promise.resolve({ id: "e-1" }) }
    );
    expect(bulkRes.status).toBe(200);
    const bulkJson = await bulkRes.json();
    expect(bulkJson.queuedCount).toBe(0);
    expect(bulkJson.skippedSuppressed).toBe(1);

    // Admin registration list attaches emailSuppressed: true; masked role hides it; UI renders badge
    const regList = await listEventRegistrations({
      tenantId: "t-1",
      eventId: "e-1",
      viewerRole: "ADMIN",
    });
    expect(regList.items[0].emailSuppressed).toBe(true);

    const maskedList = await listEventRegistrations({
      tenantId: "t-1",
      eventId: "e-1",
      viewerRole: "RECEPTIONIST",
    });
    expect(maskedList.items[0].emailSuppressed).toBe(false);

    const regUiSrc = fs.readFileSync(
      path.join(process.cwd(), "app", "admin", "events", "[id]", "registrations", "page.tsx"),
      "utf8"
    );
    expect(regUiSrc).toContain("Email này không nhận được thư");
  });

  it("E-19: Dòng chân cố định + token unsubscribe đã ký (không lộ email) chặn EVENT nhưng KHÔNG chặn SYSTEM_CRITICAL", async () => {
    seedCoreTenantEvent({ withCustomSmtp: false });

    // Capture outgoing mail HTML/text by inspecting sendRegistrationEmail via a failing/mocked SMTP or check composer+token
    const tok = createUnsubscribeToken({
      tenantId: "t-1",
      eventId: "e-1",
      email: "guest@vipguest.vn",
      registrationId: "reg-1",
    });
    expect(tok).toBeTruthy();
    expect(decodeURIComponent(tok!)).not.toContain("guest@vipguest.vn");
    expect(verifyUnsubscribeToken(tok)).toMatchObject({
      tenantId: "t-1",
      email: "guest@vipguest.vn",
    });

    // Invalid token rejected with 400
    const badUnsub = await publicUnsubscribePost(
      new NextRequest("https://checkin.picity.vn/api/public/email-unsubscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: "tampered.token" }),
      })
    );
    expect(badUnsub.status).toBe(400);

    // Confirm valid unsubscribe
    const okUnsub = await publicUnsubscribePost(
      new NextRequest("https://checkin.picity.vn/api/public/email-unsubscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: tok }),
      })
    );
    expect(okUnsub.status).toBe(200);

    // EVENT email is blocked (suppressed)
    const evSup = await checkEmailSuppressed("guest@vipguest.vn", "t-1", { deliveryKind: "EVENT" });
    expect(evSup).toEqual({ suppressed: true, reason: "UNSUBSCRIBED" });

    const evSendBlocked = await sendRegistrationEmail({
      registrationId: "reg-1",
      type: "THANK_YOU",
      sentBy: "ADMIN",
    });
    expect(evSendBlocked.success).toBe(false);
    expect(evSendBlocked.suppressed).toBe(true);
    expect(evSendBlocked.errorCode).toBe("EMAIL_SUPPRESSED");

    // SYSTEM_CRITICAL (e.g., PAYMENT_RECEIPT) is NOT blocked by UNSUBSCRIBED!
    const critSup = await checkEmailSuppressed("guest@vipguest.vn", "t-1", {
      deliveryKind: "SYSTEM_CRITICAL",
    });
    expect(critSup).toEqual({ suppressed: false });

    mockState.orders.push({
      id: "ord-unsub-1",
      tenantId: "t-1",
      orderDisplayCode: "PICITY-20261119-0009",
      kind: "SUBSCRIPTION",
      plan: "STANDARD",
      cycle: "MONTHLY",
      amountVnd: 49000,
      paidAmount: 49000,
      status: "PAID",
      createdAt: "2026-11-19T01:00:00.000Z",
    });
    const receiptRes = await processSystemBillingJob({
      scope: "SYSTEM",
      template: "PAYMENT_RECEIPT",
      orderId: "ord-unsub-1",
      tenantId: "t-1",
      toEmail: "guest@vipguest.vn",
      idempotencyKey: "rcpt-unsub-1",
    });
    expect(receiptRes.status).toBe("SUCCEEDED");
  });

  it("E-20 & E-21: Chống giả mạo tên hiển thị & làm sạch HTML mẫu theo gói", async () => {
    seedCoreTenantEvent({ plan: "FREE", billingStatus: "FREE", withCustomSmtp: true });

    // E-20: Unit + API checks on spoofed display names (including Vietnamese diacritics!)
    expect(() => validateSenderDisplayName("Pícìty Events", ["picity"])).toThrow(/trùng hoặc gây nhầm lẫn/i);
    expect(() => validateSenderDisplayName("Support <x@y.com>", ["picity"])).toThrow();
    expect(() => validateSenderDisplayName("https://phish.vn", ["picity"])).toThrow();

    await expect(
      updateTenantEmailSettings("t-1", "u-admin-1", {
        fromName: "Picity Hệ Thống",
      })
    ).rejects.toMatchObject({ statusCode: 422, code: "SPOOFED_FROM_NAME" });

    // E-21: Sanitizer strips dangerous tags/handlers and strips external links on FREE plan while keeping {{ticketUrl}}
    const dirtyHtml = `<p onclick="alert(1)">Kính mời<script>steal()</script><iframe src="https://bad"></iframe> <a href="https://spam-link.com">Click ngoài</a> và <a href="{{ticketUrl}}">Vé của bạn</a></p>`;
    const freeSanitized = sanitizeEmailTemplateHtml(dirtyHtml, { allowExternalLinks: false });
    expect(freeSanitized).not.toContain("<script");
    expect(freeSanitized).not.toContain("<iframe");
    expect(freeSanitized).not.toContain("onclick");
    expect(freeSanitized).not.toContain("https://spam-link.com");
    expect(freeSanitized).toContain("Click ngoài");
    expect(freeSanitized).toContain('href="{{ticketUrl}}"');

    const paidSanitized = sanitizeEmailTemplateHtml(dirtyHtml, { allowExternalLinks: true });
    expect(paidSanitized).not.toContain("<script");
    expect(paidSanitized).toContain('href="https://spam-link.com"');

    // End-to-end save through updateTenantEmailSettings for FREE tenant applies allowExternalLinks: false
    const updated = await updateTenantEmailSettings("t-1", "u-admin-1", {
      fromName: "Công ty VIP Corp",
      invitationBodyHtml: dirtyHtml,
    });
    expect(updated.fromName).toBe("Công ty VIP Corp");
    expect(updated.invitationBodyHtml).not.toContain("<script");
    expect(updated.invitationBodyHtml).not.toContain("https://spam-link.com");
    expect(updated.invitationBodyHtml).toContain("{{ticketUrl}}");
  });

  it("E-24: Tách quyền use_custom_email vs customDomainsEnabled, grant CUSTOM_EMAIL & SQL migration 0025/0026", async () => {
    seedCoreTenantEvent({ plan: "FREE", billingStatus: "FREE", withCustomSmtp: false });

    // 1. All plans allow use_custom_email by default EVEN when customDomainsEnabled=false
    const checkFree = can(
      {
        id: "t-free",
        plan: "FREE",
        status: "ACTIVE",
        registrationSource: "SELF_SIGNUP",
        hasPaidSubscription: false,
        allowCustomDomains: false,
        featureFlags: { customDomainsEnabled: false, customEmailServerEnabled: true },
      },
      null,
      "use_custom_email"
    );
    expect(checkFree.allowed).toBe(true);

    // 2. Kill-switch customEmailServerEnabled=false blocks use_custom_email (without breaking manage_domain)
    const killedTenant = {
      id: "t-killed",
      plan: "PREMIUM",
      status: "ACTIVE",
      registrationSource: "SELF_SIGNUP",
      hasPaidSubscription: true,
      allowCustomDomains: true,
      featureFlags: { customDomainsEnabled: true, customEmailServerEnabled: false },
    } as const;
    const checkKilled = can(killedTenant as any, null, "use_custom_email");
    expect(checkKilled.allowed).toBe(false);
    expect(checkKilled.code).toBe("FEATURE_DISABLED");

    const checkDomainStillAllowed = can(killedTenant as any, null, "manage_domain");
    expect(checkDomainStillAllowed.allowed).toBe(true);

    // 3. Grant & Revoke CUSTOM_EMAIL feature grant
    const grant = await createFeatureGrant({
      actorUserId: "u-super-1",
      tenantId: "t-1",
      feature: "CUSTOM_EMAIL",
      reason: "Đã bật từ Phase 1",
    });
    expect(grant.feature).toBe("CUSTOM_EMAIL");
    const revoked = await revokeFeatureGrant({
      actorUserId: "u-super-1",
      grantId: grant.id,
      revokeReason: "Hết thời hạn dùng ngoại lệ",
    });
    expect(revoked.revokedAt).toBeTruthy();

    // 4. Verify migrations 0025 & 0026 structure
    const mig25 = fs.readFileSync(
      path.join(process.cwd(), "supabase", "migrations", "0025_email_suppressions_and_priority.sql"),
      "utf8"
    );
    expect(mig25).toContain("CREATE TABLE IF NOT EXISTS public.email_suppressions");
    expect(mig25).toContain("ADD COLUMN IF NOT EXISTS priority smallint NOT NULL DEFAULT 0");
    expect(mig25).toContain('ADD COLUMN IF NOT EXISTS "providerMessageId" text');

    const mig26 = fs.readFileSync(
      path.join(process.cwd(), "supabase", "migrations", "0026_backfill_custom_email_grants.sql"),
      "utf8"
    );
    expect(mig26).toContain("INSERT INTO public.tenant_feature_grants");
    expect(mig26).toContain("'CUSTOM_EMAIL'");
    expect(mig26).toContain("'SYSTEM_BACKFILL'");
    expect(mig26).toContain("customEmailServerEnabled");
  });

  it("E-25 & C.9 & §28.12: Nhóm 6 hợp nhất logs không lộ PII, cảnh báo COMPLAINT>=1 & tạm dừng gửi theo tenant", async () => {
    seedCoreTenantEvent({ withCustomSmtp: false });

    mockState.emailLogs.push({
      id: "ev-log-secret",
      tenantId: "t-1",
      registrationId: "reg-1",
      eventId: "e-1",
      type: "INVITATION",
      toEmail: "hidden.guest@private.vn",
      route: "FALLBACK",
      fallbackReason: "CUSTOM_ERROR:AUTH_REJECTED",
      status: "FAILED",
      errorMessage: "535 error for hidden.guest@private.vn Bearer tok_secret_123",
      createdAt: new Date().toISOString(),
    });
    mockState.systemEmailLogs.push(
      {
        id: "sys-log-crit",
        scope: "SYSTEM",
        kind: "CRITICAL",
        route: "SYSTEM",
        tenantId: "t-1",
        template: "PAYMENT_RECEIPT",
        toEmail: "buyer.pii@private.vn",
        status: "SENT",
        idempotencyKey: "k-1",
        createdAt: new Date().toISOString(),
      },
      {
        id: "sys-log-notice",
        scope: "SYSTEM",
        kind: "NOTICE",
        route: "SYSTEM",
        tenantId: "t-1",
        template: "TRIAL_REMINDER_4D",
        toEmail: "admin1@vipcorp.vn",
        status: "SENT",
        idempotencyKey: "k-2",
        createdAt: new Date().toISOString(),
      }
    );

    const opsRes = await superOpsGet(
      new NextRequest("https://checkin.picity.vn/api/super/ops", { method: "GET" })
    );
    expect(opsRes.status).toBe(200);
    const opsJson = await opsRes.json();

    expect(opsJson.unifiedEmailLogs).toHaveLength(3);
    const kinds = opsJson.unifiedEmailLogs.map((l: any) => l.kind);
    expect(kinds).toContain("EVENT");
    expect(kinds).toContain("SYSTEM_CRITICAL");
    expect(kinds).toContain("SYSTEM_NOTICE");

    // Zero recipient PII or tokens exposed anywhere in unified logs
    const serialized = JSON.stringify(opsJson.unifiedEmailLogs);
    expect(serialized).not.toContain("hidden.guest@private.vn");
    expect(serialized).not.toContain("buyer.pii@private.vn");
    expect(serialized).not.toContain("tok_secret_123");
    expect(serialized).toContain("[email]");
    expect(serialized).toContain("Bearer [REDACTED]");

    // Filter by emailKind=SYSTEM_CRITICAL
    const critOnly = await getSuperOpsSnapshot({ emailKind: "SYSTEM_CRITICAL" });
    expect(critOnly.unifiedEmailLogs).toHaveLength(1);
    expect(critOnly.unifiedEmailLogs[0].kind).toBe("SYSTEM_CRITICAL");

    // Complaint webhook stores global suppression (tenantId = null) & triggers CRITICAL alert at >= 1
    const complaintRes = await webhookEmailEventsPost(
      new NextRequest("https://checkin.picity.vn/api/webhooks/email-events", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-webhook-secret": TEST_WEBHOOK_SECRET,
        },
        body: JSON.stringify({ event: "complaint", email: "complainer@corp.vn" }),
      })
    );
    expect(complaintRes.status).toBe(200);
    const compRow = mockState.emailSuppressions.find(
      (s) => s.emailNormalized === "complainer@corp.vn"
    );
    expect(compRow?.reason).toBe("COMPLAINT");
    expect(compRow?.tenantId).toBeNull();

    // Global suppression blocks EVEN an unrelated Tenant #2!
    const supTenant2 = await checkEmailSuppressed("complainer@corp.vn", "t-other-tenant");
    expect(supTenant2).toEqual({ suppressed: true, reason: "COMPLAINT" });

    const alertSnap = await evaluateProactiveAlerts();
    expect(
      alertSnap.alerts.some(
        (a) => a.ruleKey === "SPAM_COMPLAINT_DETECTED" && a.severity === "CRITICAL"
      )
    ).toBe(true);

    // Super Admin pauses email sending for t-1 WITHOUT locking tenant account
    const pauseRes = await superOpsPost(
      new NextRequest("https://checkin.picity.vn/api/super/ops", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "toggle-tenant-email-sending",
          tenantId: "t-1",
          enabled: false,
        }),
      })
    );
    expect(pauseRes.status).toBe(200);
    expect(mockState.tenants[0].status).toBe("ACTIVE"); // Account stays ACTIVE!

    const pausedSend = await sendRegistrationEmail({
      registrationId: "reg-1",
      type: "INVITATION",
      sentBy: "ADMIN",
    });
    expect(pausedSend.success).toBe(false);
    expect(pausedSend.errorCode).toBe("EMAIL_SENDING_PAUSED");

    const bulkPausedRes = await adminSendRemindersPost(
      new NextRequest("https://checkin.picity.vn/api/admin/events/e-1/send-reminders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "REMINDER" }),
      }),
      { params: Promise.resolve({ id: "e-1" }) }
    );
    expect(bulkPausedRes.status).toBe(403);
    expect((await bulkPausedRes.json()).error.code).toBe("EMAIL_SENDING_PAUSED");

    const settingsPaused = await getTenantEmailSettings("t-1");
    expect(settingsPaused.emailSendingEnabled).toBe(false);
  });
});
