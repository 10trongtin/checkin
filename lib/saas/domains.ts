import dns from "node:dns/promises";
import { randomBytes } from "crypto";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { logAudit } from "@/lib/audit/log";
import { checkCustomDomainLimit, getTenantPlanLimits } from "@/lib/saas/limits";
import {
  getAdminHosts,
  getAppPathBaseUrl,
  getDomainCnameTarget,
  getEffectiveEventBaseUrl,
  getSaasRootDomain,
  isOwnedRootDomain,
  isSaasEnabled,
  normalizeHost,
} from "@/lib/saas/config";
import { invalidateHostCache } from "@/lib/saas/host";
import { isWildcardSubdomainReady } from "@/lib/super/system-settings";

export { getDomainCnameTarget };

export type DomainStatusType =
  | "PENDING_DNS"
  | "PENDING_VERIFY"
  | "SSL_PENDING"
  | "ACTIVE"
  | "FAILED"
  | "DISABLED";

export interface DnsLookupAdapter {
  resolveCname: (hostname: string) => Promise<string[]>;
  resolveTxt: (hostname: string) => Promise<string[][]>;
}

export interface VercelDomainsAdapter {
  addDomain: (hostname: string) => Promise<{ ok: boolean; providerDomainId?: string; verified?: boolean; error?: string }>;
  getDomainStatus: (hostname: string) => Promise<{
    ok: boolean;
    exists: boolean;
    verified: boolean;
    sslReady: boolean;
    misconfigured: boolean;
    rawState?: string;
    error?: string;
  }>;
  removeDomain: (hostname: string) => Promise<{ ok: boolean; error?: string }>;
}

const defaultDnsAdapter: DnsLookupAdapter = {
  resolveCname: (hostname: string) => dns.resolveCname(hostname),
  resolveTxt: (hostname: string) => dns.resolveTxt(hostname),
};

function createDomainError(message: string, statusCode: number, code: string): Error {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

const KNOWN_MULTI_LEVEL_PUBLIC_SUFFIXES = new Set([
  "com.vn",
  "net.vn",
  "org.vn",
  "edu.vn",
  "gov.vn",
  "info.vn",
  "biz.vn",
  "ac.vn",
  "name.vn",
  "pro.vn",
  "health.vn",
  "int.vn",
  "co.uk",
  "org.uk",
  "ac.uk",
  "com.au",
  "net.au",
  "org.au",
  "co.jp",
  "ne.jp",
  "or.jp",
  "com.sg",
  "com.hk",
  "com.tw",
  "co.kr",
  "com.my",
  "co.th",
  "co.id",
]);

export function isSecondLevelPublicSuffix(hostname: string): boolean {
  const clean = normalizeHost(hostname);
  return KNOWN_MULTI_LEVEL_PUBLIC_SUFFIXES.has(clean);
}

/**
 * Extracts the registrable root domain (e.g. `checkin.congty.com.vn` -> `congty.com.vn`,
 * `checkin.chudautu.vn` -> `chudautu.vn`).
 */
export function extractRootDomain(hostname: string): string {
  const clean = normalizeHost(hostname);
  const parts = clean.split(".").filter(Boolean);
  if (parts.length <= 2) return clean;
  const lastTwo = parts.slice(-2).join(".");
  if (KNOWN_MULTI_LEVEL_PUBLIC_SUFFIXES.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join(".");
  }
  return lastTwo;
}

export function getSubdomainPrefixLabel(hostname: string): string {
  const clean = normalizeHost(hostname);
  const root = extractRootDomain(clean);
  if (clean === root || !clean.endsWith(`.${root}`)) {
    return clean;
  }
  return clean.slice(0, clean.length - root.length - 1);
}

export function getDomainTxtPrefix(): string {
  return (process.env.DOMAIN_TXT_PREFIX || "_picity-verify").trim().replace(/\.+$/, "");
}

export function getTxtRecordName(hostname: string): string {
  return `${getDomainTxtPrefix()}.${hostname}`;
}

export function buildDomainDnsInstructions(hostname: string, txtToken: string | null) {
  const cleanHost = normalizeHost(hostname);
  const rootDomain = extractRootDomain(cleanHost);
  const cnameShortName = getSubdomainPrefixLabel(cleanHost);
  const cnameTarget = getDomainCnameTarget();
  const txtName = getTxtRecordName(cleanHost);
  const txtShortName = `${getDomainTxtPrefix()}.${cnameShortName}`;
  const txtValue = txtToken || "";

  const itBundle = [
    `Nhờ anh/chị IT thêm giúp 2 bản ghi DNS dưới đây cho tên miền ${cleanHost}:`,
    "",
    `1) Bản ghi trỏ địa chỉ web:`,
    `- Loại (Type): CNAME`,
    `- Tên (Name/Host): ${cleanHost}${cnameShortName !== cleanHost ? ` (nếu trang quản lý DNS tự nối đuôi .${rootDomain} thì chỉ nhập: ${cnameShortName})` : ""}`,
    `- Giá trị (Target/Value): ${cnameTarget}`,
    `- Lưu ý Cloudflare (nếu có): Tắt Proxy (chọn DNS only / đám mây xám)`,
    "",
    `2) Bản ghi xác minh quyền sở hữu:`,
    `- Loại (Type): TXT`,
    `- Tên (Name/Host): ${txtName}${cnameShortName !== cleanHost ? ` (hoặc: ${txtShortName})` : ""}`,
    `- Giá trị (Value): ${txtValue}`,
    "",
    `Sau khi thêm xong anh/chị nhắn lại để bên em kích hoạt nhé. Cảm ơn anh/chị!`,
  ].join("\n");

  return {
    cnameType: "CNAME" as const,
    cnameName: cleanHost,
    cnameShortName,
    cnameTarget,
    txtType: "TXT" as const,
    txtName,
    txtShortName,
    txtValue,
    rootDomain,
    itBundle,
  };
}

export function normalizeAndValidateCustomHostname(rawHostname: string): string {
  if (!rawHostname || typeof rawHostname !== "string") {
    throw createDomainError("Vui lòng nhập tên miền bạn muốn sử dụng.", 422, "DOMAIN_INVALID");
  }

  let candidate = rawHostname.trim().toLowerCase();
  if (candidate.includes("*")) {
    throw createDomainError("Tên miền không được chứa ký tự đại diện (*).", 422, "DOMAIN_INVALID");
  }

  // Strip protocol/path if pasted as URL
  if (candidate.startsWith("http://") || candidate.startsWith("https://")) {
    try {
      candidate = new URL(candidate).hostname.toLowerCase();
    } catch {
      throw createDomainError("Tên miền không đúng định dạng (ví dụ: sukien.congty.vn).", 422, "DOMAIN_INVALID");
    }
  } else {
    candidate = candidate.split("/")[0].split("?")[0].split("#")[0];
  }

  candidate = normalizeHost(candidate);

  if (!candidate || /^\d{1,3}(\.\d{1,3}){3}$/.test(candidate)) {
    throw createDomainError("Vui lòng nhập tên miền hợp lệ, không dùng địa chỉ IP.", 422, "DOMAIN_INVALID");
  }

  const fqdnRegex = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
  if (!fqdnRegex.test(candidate)) {
    throw createDomainError("Tên miền không đúng định dạng (ví dụ: sukien.congty.vn).", 422, "DOMAIN_INVALID");
  }

  const rootDomain = getSaasRootDomain();
  const adminHosts = getAdminHosts();
  if (
    adminHosts.includes(candidate) ||
    (rootDomain && (candidate === rootDomain || candidate.endsWith(`.${rootDomain}`)))
  ) {
    throw createDomainError(
      "Tên miền này thuộc hệ thống mặc định. Vui lòng nhập tên miền riêng của đơn vị bạn.",
      422,
      "DOMAIN_RESERVED"
    );
  }

  if (candidate === extractRootDomain(candidate)) {
    throw createDomainError(
      `Vui lòng nhập tên miền phụ (ví dụ: checkin.${candidate} hoặc dangky.${candidate}), không dùng tên miền gốc để tránh ảnh hưởng website chính và dễ cấu hình hơn.`,
      422,
      "DOMAIN_SUBDOMAIN_REQUIRED"
    );
  }

  return candidate;
}

/**
 * Translates internal domain statuses into user-friendly Vietnamese messages (§18.7).
 */
export function translateDomainStatusForBuyer(params: {
  status: string;
  isPrimary: boolean;
  hostname: string;
  effectiveRegistrationUrl: string;
  lastError?: string | null;
}) {
  const { status, isPrimary, effectiveRegistrationUrl, lastError } = params;

  switch (status) {
    case "ACTIVE":
      return {
        label: "Đã sẵn sàng",
        tone: "success" as const,
        summary: isPrimary
          ? "Link chính của sự kiện đang dùng tên miền riêng này."
          : `Tên miền đã sẵn sàng, nhưng link quảng bá hiện tại vẫn đang là link mặc định (${effectiveRegistrationUrl}). Bấm "Đặt làm link chính" để chuyển sang tên miền này.`,
        actionRequired: false,
        canServeTraffic: true,
      };
    case "SSL_PENDING":
      return {
        label: "Sắp sẵn sàng",
        tone: "info" as const,
        summary: `Đã xác minh xong quyền sở hữu và đang hoàn tất kết nối an toàn. Bạn chưa cần làm gì thêm — link mặc định (${effectiveRegistrationUrl}) vẫn đang chạy bình thường.`,
        actionRequired: false,
        canServeTraffic: false,
      };
    case "FAILED":
      if (lastError?.startsWith("PROVIDER_ERROR:")) {
        return {
          label: "Cần hỗ trợ kích hoạt kết nối",
          tone: "warning" as const,
          summary: `Tên miền đã trỏ đúng nhưng bước kích hoạt chứng chỉ bảo mật trên máy chủ gặp sự cố. Link mặc định (${effectiveRegistrationUrl}) vẫn đang chạy bình thường — vui lòng báo quản trị nền tảng kiểm tra.`,
          actionRequired: true,
          canServeTraffic: false,
        };
      }
      return {
        label: "Tên miền chưa trỏ về hệ thống",
        tone: "warning" as const,
        summary: `Đang dùng link mặc định (${effectiveRegistrationUrl}), bạn vẫn gửi link này cho sale được. Hãy kiểm tra lại 2 dòng cấu hình bên dưới để gửi lại cho IT.`,
        actionRequired: true,
        canServeTraffic: false,
      };
    case "DISABLED":
      return {
        label: "Đã gỡ",
        tone: "neutral" as const,
        summary: "Tên miền riêng này đã ngừng sử dụng.",
        actionRequired: false,
        canServeTraffic: false,
      };
    case "PENDING_VERIFY":
    case "PENDING_DNS":
    default:
      return {
        label: "Đang chờ tên miền cập nhật",
        tone: "pending" as const,
        summary: `Thường mất 15 phút tới 24 giờ sau khi IT cập nhật tên miền; hệ thống đang tự kiểm tra. Trong lúc chờ, link mặc định (${effectiveRegistrationUrl}) vẫn chạy bình thường.`,
        actionRequired: false,
        canServeTraffic: false,
      };
  }
}

export function createVercelDomainsAdapter(): VercelDomainsAdapter {
  const token = process.env.VERCEL_API_TOKEN?.trim() || "";
  const projectId = process.env.VERCEL_PROJECT_ID?.trim() || "";
  const teamId = process.env.VERCEL_TEAM_ID?.trim() || "";

  const teamQuery = teamId ? `?teamId=${encodeURIComponent(teamId)}` : "";

  const headers = () => ({
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  });

  const missingCreds = () => !token || !projectId;

  return {
    async addDomain(hostname: string) {
      if (missingCreds()) {
        return {
          ok: false,
          error: "Chưa cấu hình VERCEL_API_TOKEN hoặc VERCEL_PROJECT_ID trên máy chủ.",
        };
      }
      try {
        const res = await fetch(
          `https://api.vercel.com/v10/projects/${encodeURIComponent(projectId)}/domains${teamQuery}`,
          {
            method: "POST",
            headers: headers(),
            body: JSON.stringify({ name: hostname }),
          }
        );
        const data: any = await res.json().catch(() => ({}));
        if (!res.ok && res.status !== 409) {
          return {
            ok: false,
            error: data?.error?.message || `Vercel API HTTP ${res.status}`,
          };
        }
        return {
          ok: true,
          providerDomainId: data?.name || hostname,
          verified: Boolean(data?.verified),
        };
      } catch (err: any) {
        return { ok: false, error: err?.message || "Lỗi kết nối Vercel Domains API" };
      }
    },

    async getDomainStatus(hostname: string) {
      if (missingCreds()) {
        return {
          ok: false,
          exists: false,
          verified: false,
          sslReady: false,
          misconfigured: true,
          error: "Chưa cấu hình VERCEL_API_TOKEN hoặc VERCEL_PROJECT_ID trên máy chủ.",
        };
      }
      try {
        const domainRes = await fetch(
          `https://api.vercel.com/v9/projects/${encodeURIComponent(projectId)}/domains/${encodeURIComponent(hostname)}${teamQuery}`,
          { headers: headers(), cache: "no-store" }
        );
        if (domainRes.status === 404) {
          return {
            ok: true,
            exists: false,
            verified: false,
            sslReady: false,
            misconfigured: true,
            rawState: "NOT_FOUND",
          };
        }
        const domainData: any = await domainRes.json().catch(() => ({}));
        if (!domainRes.ok) {
          return {
            ok: false,
            exists: false,
            verified: false,
            sslReady: false,
            misconfigured: true,
            error: domainData?.error?.message || `Vercel API HTTP ${domainRes.status}`,
          };
        }

        const cfgRes = await fetch(
          `https://api.vercel.com/v6/domains/${encodeURIComponent(hostname)}/config${teamQuery}`,
          { headers: headers(), cache: "no-store" }
        );
        const cfgData: any = cfgRes.ok ? await cfgRes.json().catch(() => ({})) : {};

        const verified = Boolean(domainData?.verified);
        const misconfigured = Boolean(cfgData?.misconfigured);
        const sslReady = verified && !misconfigured;

        return {
          ok: true,
          exists: true,
          verified,
          sslReady,
          misconfigured,
          rawState: sslReady ? "ISSUED" : verified ? "PROVISIONING" : "UNVERIFIED",
        };
      } catch (err: any) {
        return {
          ok: false,
          exists: false,
          verified: false,
          sslReady: false,
          misconfigured: true,
          error: err?.message || "Lỗi kiểm tra trạng thái chứng chỉ từ Vercel",
        };
      }
    },

    async removeDomain(hostname: string) {
      if (missingCreds()) {
        return {
          ok: true,
        };
      }
      try {
        const res = await fetch(
          `https://api.vercel.com/v9/projects/${encodeURIComponent(projectId)}/domains/${encodeURIComponent(hostname)}${teamQuery}`,
          {
            method: "DELETE",
            headers: headers(),
          }
        );
        if (res.ok || res.status === 404) {
          return { ok: true };
        }
        const data: any = await res.json().catch(() => ({}));
        return {
          ok: false,
          error: data?.error?.message || `Vercel revoke HTTP ${res.status}`,
        };
      } catch (err: any) {
        return { ok: false, error: err?.message || "Lỗi gỡ tên miền trên Vercel" };
      }
    },
  };
}

export async function checkDnsRecordsForCustomDomain(
  hostname: string,
  txtToken: string | null,
  dnsAdapter: DnsLookupAdapter = defaultDnsAdapter
): Promise<{
  cnameValid: boolean;
  txtValid: boolean;
  cnameFound: string[];
  txtFound: string[];
  errorDetail?: string;
}> {
  const expectedTarget = getDomainCnameTarget();
  let cnameFound: string[] = [];
  let cnameValid = false;
  const errors: string[] = [];

  try {
    const rawCnames = await dnsAdapter.resolveCname(hostname);
    cnameFound = rawCnames.map((c) => normalizeHost(c)).filter(Boolean);
    cnameValid = cnameFound.some(
      (target) =>
        target === expectedTarget ||
        target.endsWith(".vercel-dns.com") ||
        target === "cname.vercel-dns.com"
    );
  } catch (err: any) {
    errors.push(`CNAME(${hostname}): ${err?.code || err?.message || "NOT_FOUND"}`);
  }

  let txtFound: string[] = [];
  let txtValid = false;
  if (!txtToken) {
    txtValid = true;
  } else {
    const txtName = getTxtRecordName(hostname);
    try {
      const rawTxt = await dnsAdapter.resolveTxt(txtName);
      txtFound = rawTxt.map((chunks) => chunks.join("").trim());
      txtValid = txtFound.includes(txtToken);
    } catch (err: any) {
      errors.push(`TXT(${txtName}): ${err?.code || err?.message || "NOT_FOUND"}`);
    }
  }

  return {
    cnameValid,
    txtValid,
    cnameFound,
    txtFound,
    errorDetail: errors.length > 0 ? errors.join("; ") : undefined,
  };
}

/**
 * Verifies real SPF, DKIM and DMARC records for Level 2 custom sender email (§10.5, §17.6).
 */
export async function verifyEmailSenderDomainDns(
  senderDomain: string,
  dnsAdapter: DnsLookupAdapter = defaultDnsAdapter,
  customDkimSelectors: string[] = []
): Promise<{
  domain: string;
  verified: boolean;
  spfOk: boolean;
  dkimOk: boolean;
  dmarcOk: boolean;
  spfRecordFound: string | null;
  dkimSelectorFound: string | null;
  dmarcRecordFound: string | null;
  checkedAt: string;
}> {
  const cleanDomain = normalizeHost(senderDomain);
  let spfOk = false;
  let spfRecordFound: string | null = null;
  try {
    const txtRows = await dnsAdapter.resolveTxt(cleanDomain);
    const flat = txtRows.map((c) => c.join("").trim());
    const match = flat.find((r) => /^v=spf1\b/i.test(r));
    if (match) {
      spfOk = true;
      spfRecordFound = match;
    }
  } catch {
    // Missing SPF TXT
  }

  let dkimOk = false;
  let dkimSelectorFound: string | null = null;
  const selectors = Array.from(
    new Set([
      ...customDkimSelectors,
      "resend",
      "brevo1",
      "brevo2",
      "mail",
      "default",
      "s1",
      "s2",
      "k1",
      "picity",
    ])
  );
  for (const selector of selectors) {
    const host = `${selector}._domainkey.${cleanDomain}`;
    try {
      const txtRows = await dnsAdapter.resolveTxt(host);
      const flat = txtRows.map((c) => c.join("").trim());
      if (flat.some((r) => /v=DKIM1|p=/i.test(r))) {
        dkimOk = true;
        dkimSelectorFound = selector;
        break;
      }
    } catch {
      try {
        const cnames = await dnsAdapter.resolveCname(host);
        if (cnames.length > 0) {
          dkimOk = true;
          dkimSelectorFound = selector;
          break;
        }
      } catch {
        // Not present under this selector
      }
    }
  }

  let dmarcOk = false;
  let dmarcRecordFound: string | null = null;
  try {
    const dmarcRows = await dnsAdapter.resolveTxt(`_dmarc.${cleanDomain}`);
    const flat = dmarcRows.map((c) => c.join("").trim());
    const match = flat.find((r) => /^v=DMARC1\b/i.test(r));
    if (match) {
      dmarcOk = true;
      dmarcRecordFound = match;
    }
  } catch {
    // Missing DMARC
  }

  return {
    domain: cleanDomain,
    verified: spfOk && dkimOk && dmarcOk,
    spfOk,
    dkimOk,
    dmarcOk,
    spfRecordFound,
    dkimSelectorFound,
    dmarcRecordFound,
    checkedAt: new Date().toISOString(),
  };
}

export interface ResolvedEffectiveDomainInfo {
  baseUrl: string;
  landingUrl: string;
  pathLandingUrl: string;
  embedUrl: string;
  scriptSrc: string;
  usesSubdomain: boolean;
  usesCustomDomain: boolean;
  activePrimaryHostname: string | null;
  activePrimaryDomainId: string | null;
}

/**
 * Resolves the effective domain of an event following §17.6 priority:
 * 1. Active primary custom domain (`event_domains`: isPrimary = true AND status = ACTIVE)
 * 2. Event subdomain (`<eventSlug>.<SAAS_ROOT_DOMAIN>`) when SAAS_ENABLED=true
 * 3. Default APP_BASE_URL / fallback
 */
export async function getEffectiveEventDomainInfo(
  eventId: string,
  eventSlug: string,
  fallbackBaseUrl?: string
): Promise<ResolvedEffectiveDomainInfo> {
  const cleanSlug = eventSlug.trim().toLowerCase();

  if (isSaasEnabled()) {
    const [primaryCustom] = await db
      .select({
        id: schema.eventDomains.id,
        hostname: schema.eventDomains.hostname,
      })
      .from(schema.eventDomains)
      .where(
        and(
          eq(schema.eventDomains.eventId, eventId),
          eq(schema.eventDomains.status, "ACTIVE"),
          eq(schema.eventDomains.isPrimary, true)
        )
      )
      .limit(1);

    if (primaryCustom) {
      const baseUrl = `https://${primaryCustom.hostname}`;
      return {
        baseUrl,
        landingUrl: baseUrl,
        pathLandingUrl: `${baseUrl}/e/${cleanSlug}`,
        embedUrl: `${baseUrl}/e/${cleanSlug}/embed`,
        scriptSrc: `${baseUrl}/embed.js`,
        usesSubdomain: false,
        usesCustomDomain: true,
        activePrimaryHostname: primaryCustom.hostname,
        activePrimaryDomainId: primaryCustom.id,
      };
    }
  }

  const rootDomain = getSaasRootDomain();
  const wildcardReady = await isWildcardSubdomainReady();
  const usesSubdomain = Boolean(wildcardReady && rootDomain && cleanSlug);
  const baseUrl = usesSubdomain
    ? getEffectiveEventBaseUrl(cleanSlug, fallbackBaseUrl, { wildcardConfigured: true })
    : getAppPathBaseUrl(fallbackBaseUrl);
  const pathBase = getAppPathBaseUrl(fallbackBaseUrl);

  return {
    baseUrl,
    landingUrl: usesSubdomain ? baseUrl : `${pathBase}/e/${cleanSlug}`,
    pathLandingUrl: `${pathBase}/e/${cleanSlug}`,
    embedUrl: `${baseUrl}/e/${cleanSlug}/embed`,
    scriptSrc: `${baseUrl}/embed.js`,
    usesSubdomain,
    usesCustomDomain: false,
    activePrimaryHostname: null,
    activePrimaryDomainId: null,
  };
}

function formatDomainView(
  row: typeof schema.eventDomains.$inferSelect,
  effectiveLandingUrl: string
) {
  const translation = translateDomainStatusForBuyer({
    status: row.status,
    isPrimary: row.isPrimary,
    hostname: row.hostname,
    effectiveRegistrationUrl: effectiveLandingUrl,
    lastError: row.lastError,
  });

  return {
    id: row.id,
    hostname: row.hostname,
    type: row.type,
    isPrimary: row.isPrimary,
    status: row.status,
    sslStatus: row.sslStatus,
    lastCheckedAt: row.lastCheckedAt,
    lastError: row.lastError,
    verifiedAt: row.verifiedAt,
    createdAt: row.createdAt,
    dnsInstructions: buildDomainDnsInstructions(row.hostname, row.txtToken),
    buyerStatus: translation,
  };
}

export async function listEventDomains(tenantId: string, eventId: string, fallbackBaseUrl?: string) {
  const [event] = await db
    .select({
      id: schema.events.id,
      slug: schema.events.slug,
      name: schema.events.name,
      status: schema.events.status,
    })
    .from(schema.events)
    .where(and(eq(schema.events.id, eventId), eq(schema.events.tenantId, tenantId)))
    .limit(1);

  if (!event) {
    throw createDomainError("Sự kiện không tồn tại", 404, "EVENT_NOT_FOUND");
  }

  const [effective, rows, planInfo, tenantEventsRaw, domainCountRows] = await Promise.all([
    getEffectiveEventDomainInfo(event.id, event.slug, fallbackBaseUrl),
    db
      .select()
      .from(schema.eventDomains)
      .where(
        and(
          eq(schema.eventDomains.tenantId, tenantId),
          eq(schema.eventDomains.eventId, eventId),
          ne(schema.eventDomains.status, "DISABLED")
        )
      )
      .orderBy(desc(schema.eventDomains.isPrimary), desc(schema.eventDomains.createdAt)),
    getTenantPlanLimits(tenantId),
    db
      .select({
        id: schema.events.id,
        name: schema.events.name,
        status: schema.events.status,
      })
      .from(schema.events)
      .where(and(eq(schema.events.tenantId, tenantId), ne(schema.events.status, "DELETED")))
      .orderBy(desc(schema.events.createdAt))
      .limit(50),
    db
      .select({
        eventId: schema.eventDomains.eventId,
        count: sql<number>`count(*)::int`,
      })
      .from(schema.eventDomains)
      .where(
        and(
          eq(schema.eventDomains.tenantId, tenantId),
          ne(schema.eventDomains.status, "DISABLED")
        )
      )
      .groupBy(schema.eventDomains.eventId),
  ]);

  const domainCountByEvent = new Map<string, number>();
  for (const dc of domainCountRows) {
    domainCountByEvent.set(dc.eventId, Number(dc.count) || 0);
  }
  const tenantEvents = tenantEventsRaw.map((ev) => ({
    ...ev,
    domainCount: domainCountByEvent.get(ev.id) ?? 0,
  }));

  const maxPerEvent = planInfo.limits.maxCustomDomainsPerEvent;
  const disabledBySuperAdmin =
    !planInfo.allowCustomDomains || !planInfo.featureFlags.customDomainsEnabled;
  const rootOrBase = getSaasRootDomain() || normalizeHost(fallbackBaseUrl || getAppPathBaseUrl(fallbackBaseUrl));

  return {
    event,
    effective,
    saasEnabled: isSaasEnabled(),
    usingFreeVercelPlatform: !isOwnedRootDomain(rootOrBase),
    cnameTarget: getDomainCnameTarget(),
    txtPrefix: getDomainTxtPrefix(),
    limits: {
      customDomainsEnabled: maxPerEvent > 0,
      disabledBySuperAdmin,
      maxCustomDomainsPerEvent: Number.isFinite(maxPerEvent) ? maxPerEvent : null,
      currentCount: rows.length,
    },
    tenantEvents,
    domains: rows.map((r) => formatDomainView(r, effective.landingUrl)),
  };
}

export async function addEventDomain(
  tenantId: string,
  eventId: string,
  actorUserId: string,
  rawHostname: string,
  ip?: string | null
) {
  const [event] = await db
    .select({ id: schema.events.id, slug: schema.events.slug })
    .from(schema.events)
    .where(and(eq(schema.events.id, eventId), eq(schema.events.tenantId, tenantId)))
    .limit(1);

  if (!event) {
    throw createDomainError("Sự kiện không tồn tại", 404, "EVENT_NOT_FOUND");
  }

  if (!isSaasEnabled()) {
    throw createDomainError(
      "Hệ thống đang chạy ở chế độ một tên miền cố định nên chưa bật tính năng gắn tên miền riêng.",
      422,
      "SAAS_DISABLED"
    );
  }

  const hostname = normalizeAndValidateCustomHostname(rawHostname);

  const limitCheck = await checkCustomDomainLimit(tenantId, eventId);
  if (!limitCheck.allowed) {
    throw createDomainError(
      limitCheck.max <= 0
        ? "Gói dịch vụ hiện tại chưa hỗ trợ tính năng Tên miền riêng cho sự kiện. Vui lòng nâng cấp gói dịch vụ."
        : `Sự kiện này đã đạt giới hạn tối đa ${limitCheck.max} tên miền riêng theo gói hiện tại.`,
      limitCheck.statusCode || (limitCheck.max <= 0 ? 403 : 422),
      limitCheck.code || (limitCheck.max <= 0 ? "PLAN_FEATURE_LOCKED" : "PLAN_DOMAIN_LIMIT")
    );
  }

  const [existing] = await db
    .select({
      id: schema.eventDomains.id,
      status: schema.eventDomains.status,
      eventId: schema.eventDomains.eventId,
      tenantId: schema.eventDomains.tenantId,
    })
    .from(schema.eventDomains)
    .where(eq(schema.eventDomains.hostname, hostname))
    .limit(1);

  const txtToken = `picity-verify=${randomBytes(16).toString("hex")}`;
  const cnameTarget = getDomainCnameTarget();
  const txtName = getTxtRecordName(hostname);

  if (existing) {
    if (existing.status === "DISABLED" && existing.tenantId === tenantId && existing.eventId === eventId) {
      const [reactivated] = await db
        .update(schema.eventDomains)
        .set({
          status: "PENDING_DNS",
          isPrimary: false,
          txtToken,
          sslStatus: null,
          lastError: null,
          lastCheckedAt: null,
          verifiedAt: null,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(schema.eventDomains.id, existing.id))
        .returning();

      await logAudit({
        tenantId,
        actorUserId,
        action: "domain.create",
        entityType: "event_domain",
        entityId: reactivated.id,
        detail: { hostname, eventId, reactivated: true },
        ip,
      });

      return {
        domainId: reactivated.id,
        hostname,
        cnameTarget,
        txtName,
        txtValue: txtToken,
        status: reactivated.status,
      };
    }

    throw createDomainError(
      "Tên miền này đã được gắn cho một sự kiện khác.",
      409,
      "DOMAIN_TAKEN"
    );
  }

  const [created] = await db
    .insert(schema.eventDomains)
    .values({
      tenantId,
      eventId,
      hostname,
      type: "CUSTOM",
      isPrimary: false,
      status: "PENDING_DNS",
      txtToken,
    })
    .returning();

  await logAudit({
    tenantId,
    actorUserId,
    action: "domain.create",
    entityType: "event_domain",
    entityId: created.id,
    detail: { hostname, eventId },
    ip,
  });

  return {
    domainId: created.id,
    hostname,
    cnameTarget,
    txtName,
    txtValue: txtToken,
    status: created.status,
  };
}

export async function verifyEventDomain(
  tenantId: string,
  eventId: string,
  domainId: string,
  actorUserId?: string | null,
  ip?: string | null,
  adapters?: {
    dns?: DnsLookupAdapter;
    vercel?: VercelDomainsAdapter;
  }
) {
  const [domain] = await db
    .select()
    .from(schema.eventDomains)
    .where(
      and(
        eq(schema.eventDomains.id, domainId),
        eq(schema.eventDomains.eventId, eventId),
        eq(schema.eventDomains.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!domain) {
    throw createDomainError("Không tìm thấy cấu hình tên miền này.", 404, "DOMAIN_NOT_FOUND");
  }

  if (domain.status === "DISABLED") {
    throw createDomainError("Tên miền này đã bị gỡ.", 422, "DOMAIN_DISABLED");
  }

  const dnsAdapter = adapters?.dns || defaultDnsAdapter;
  const vercelAdapter = adapters?.vercel || createVercelDomainsAdapter();
  const nowIso = new Date().toISOString();

  // If already ACTIVE: periodic health check per §17.5 (missing TXT alone never drops ACTIVE immediately)
  if (domain.status === "ACTIVE") {
    const dnsCheck = await checkDnsRecordsForCustomDomain(domain.hostname, null, dnsAdapter);
    const providerStatus = await vercelAdapter.getDomainStatus(domain.hostname);

    let nextStatus: DomainStatusType = "ACTIVE";
    let nextError: string | null = null;

    if (!dnsCheck.cnameValid && (!providerStatus.ok || !providerStatus.sslReady)) {
      const prevFailsMatch = (domain.lastError || "").match(/CONSECUTIVE_FAIL:(\d+)/);
      const prevFails = prevFailsMatch ? parseInt(prevFailsMatch[1], 10) : 0;
      const failCount = prevFails + 1;
      if (failCount >= 3) {
        nextStatus = "FAILED";
        nextError = `CONSECUTIVE_FAIL:${failCount} CNAME & SSL không còn trỏ về hệ thống`;
      } else {
        nextError = `CONSECUTIVE_FAIL:${failCount} Phát hiện CNAME tạm gián đoạn`;
      }
    }

    const nextTxtToken =
      nextStatus === "FAILED"
        ? domain.txtToken || `picity-verify=${randomBytes(16).toString("hex")}`
        : domain.txtToken;

    const [updated] = await db
      .update(schema.eventDomains)
      .set({
        status: nextStatus,
        isPrimary: nextStatus === "FAILED" ? false : domain.isPrimary,
        txtToken: nextTxtToken,
        sslStatus: providerStatus.rawState || domain.sslStatus,
        lastCheckedAt: nowIso,
        lastError: nextError,
        updatedAt: nowIso,
      })
      .where(eq(schema.eventDomains.id, domain.id))
      .returning();

    if (nextStatus !== domain.status) {
      invalidateHostCache();
      await logAudit({
        tenantId,
        actorUserId: actorUserId || null,
        action: "domain.status.change",
        entityType: "event_domain",
        entityId: domain.id,
        detail: { hostname: domain.hostname, from: domain.status, to: nextStatus, reason: nextError },
        ip,
      });
    }

    return {
      status: updated.status,
      sslStatus: updated.sslStatus,
      lastError: updated.lastError,
      lastCheckedAt: updated.lastCheckedAt,
    };
  }

  // Verification progression: PENDING_DNS -> PENDING_VERIFY -> SSL_PENDING -> ACTIVE (§17.5)
  const dnsCheck = await checkDnsRecordsForCustomDomain(
    domain.hostname,
    domain.txtToken,
    dnsAdapter
  );

  let nextStatus: DomainStatusType = domain.status as DomainStatusType;
  let nextSslStatus = domain.sslStatus;
  let nextError: string | null = null;
  let nextTxtToken = domain.txtToken;
  let nextProviderId = domain.providerDomainId;
  let nextVerifiedAt = domain.verifiedAt;

  if (!dnsCheck.cnameValid) {
    nextStatus = "PENDING_DNS";
    nextError = `Chưa thấy bản ghi CNAME trỏ về ${getDomainCnameTarget()}`;
  } else if (!dnsCheck.txtValid) {
    nextStatus = "PENDING_VERIFY";
    nextError = `Đã thấy CNAME nhưng chưa thấy bản ghi TXT ${getTxtRecordName(domain.hostname)}`;
  } else {
    // Both CNAME & TXT are valid -> register on Vercel Domains API & check SSL readiness
    let providerAddFailed = false;
    if (!domain.providerDomainId) {
      const addRes = await vercelAdapter.addDomain(domain.hostname);
      if (!addRes.ok) {
        providerAddFailed = true;
        nextStatus = "FAILED";
        nextError = `PROVIDER_ERROR: ${addRes.error || "Không thể đăng ký tên miền với nhà cung cấp SSL"}`;
        nextSslStatus = "ERROR";
      } else {
        nextProviderId = addRes.providerDomainId || domain.hostname;
      }
    }

    if (!providerAddFailed) {
      const providerCheck = await vercelAdapter.getDomainStatus(domain.hostname);
      if (!providerCheck.ok) {
        nextStatus = "SSL_PENDING";
        nextSslStatus = "PROVISIONING";
        nextError = providerCheck.error || null;
      } else if (providerCheck.sslReady) {
        nextStatus = "ACTIVE";
        nextSslStatus = providerCheck.rawState || "ISSUED";
        nextTxtToken = null; // Per §17.5 step 5: clear txtToken once ACTIVE
        nextVerifiedAt = nowIso;
        nextError = null;
      } else {
        nextStatus = "SSL_PENDING";
        nextSslStatus = providerCheck.rawState || "PROVISIONING";
        nextError = null;
      }
    }
  }

  const [updated] = await db
    .update(schema.eventDomains)
    .set({
      status: nextStatus,
      isPrimary: nextStatus === "FAILED" ? false : domain.isPrimary,
      sslStatus: nextSslStatus,
      providerDomainId: nextProviderId,
      txtToken: nextTxtToken,
      verifiedAt: nextVerifiedAt,
      lastCheckedAt: nowIso,
      lastError: nextError,
      updatedAt: nowIso,
    })
    .where(eq(schema.eventDomains.id, domain.id))
    .returning();

  if (nextStatus === "ACTIVE" || domain.status !== nextStatus) {
    invalidateHostCache();
  }

  await logAudit({
    tenantId,
    actorUserId: actorUserId || null,
    action: "domain.verify",
    entityType: "event_domain",
    entityId: domain.id,
    detail: {
      hostname: domain.hostname,
      previousStatus: domain.status,
      status: updated.status,
      sslStatus: updated.sslStatus,
    },
    ip,
  });

  return {
    status: updated.status,
    sslStatus: updated.sslStatus,
    lastError: updated.lastError,
    lastCheckedAt: updated.lastCheckedAt,
  };
}

export async function getEventDomainStatus(
  tenantId: string,
  eventId: string,
  domainId: string,
  adapters?: { dns?: DnsLookupAdapter; vercel?: VercelDomainsAdapter }
) {
  const [domain] = await db
    .select()
    .from(schema.eventDomains)
    .where(
      and(
        eq(schema.eventDomains.id, domainId),
        eq(schema.eventDomains.eventId, eventId),
        eq(schema.eventDomains.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!domain) {
    throw createDomainError("Không tìm thấy cấu hình tên miền này.", 404, "DOMAIN_NOT_FOUND");
  }

  // Throttle provider polling to at most once every 25s (API #19: cache <= 60s)
  const lastCheckedMs = domain.lastCheckedAt ? new Date(domain.lastCheckedAt).getTime() : 0;
  if (domain.status !== "DISABLED" && Date.now() - lastCheckedMs > 25_000) {
    return verifyEventDomain(tenantId, eventId, domainId, null, null, adapters);
  }

  return {
    status: domain.status,
    sslStatus: domain.sslStatus,
    lastError: domain.lastError,
    lastCheckedAt: domain.lastCheckedAt,
  };
}

export async function setPrimaryEventDomain(
  tenantId: string,
  eventId: string,
  domainId: string,
  actorUserId: string,
  ip?: string | null
) {
  const [domain] = await db
    .select()
    .from(schema.eventDomains)
    .where(
      and(
        eq(schema.eventDomains.id, domainId),
        eq(schema.eventDomains.eventId, eventId),
        eq(schema.eventDomains.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!domain) {
    throw createDomainError("Không tìm thấy cấu hình tên miền này.", 404, "DOMAIN_NOT_FOUND");
  }

  if (domain.status !== "ACTIVE") {
    throw createDomainError(
      "Chỉ tên miền riêng đã sẵn sàng mới đặt được làm link chính.",
      422,
      "DOMAIN_NOT_ACTIVE"
    );
  }

  await db.transaction(async (tx) => {
    await tx
      .update(schema.eventDomains)
      .set({ isPrimary: false, updatedAt: new Date().toISOString() })
      .where(and(eq(schema.eventDomains.eventId, eventId), eq(schema.eventDomains.tenantId, tenantId)));

    await tx
      .update(schema.eventDomains)
      .set({ isPrimary: true, updatedAt: new Date().toISOString() })
      .where(eq(schema.eventDomains.id, domain.id));
  });

  invalidateHostCache();

  await logAudit({
    tenantId,
    actorUserId,
    action: "domain.set_primary",
    entityType: "event_domain",
    entityId: domain.id,
    detail: { hostname: domain.hostname, eventId },
    ip,
  });

  return { success: true, hostname: domain.hostname };
}

export async function removeEventDomain(
  tenantId: string,
  eventId: string,
  domainId: string,
  actorUserId: string,
  replacementPrimary?: string | null,
  ip?: string | null,
  vercelAdapter: VercelDomainsAdapter = createVercelDomainsAdapter()
) {
  const [event] = await db
    .select({ id: schema.events.id, status: schema.events.status })
    .from(schema.events)
    .where(and(eq(schema.events.id, eventId), eq(schema.events.tenantId, tenantId)))
    .limit(1);

  if (!event) {
    throw createDomainError("Sự kiện không tồn tại", 404, "EVENT_NOT_FOUND");
  }

  const [domain] = await db
    .select()
    .from(schema.eventDomains)
    .where(
      and(
        eq(schema.eventDomains.id, domainId),
        eq(schema.eventDomains.eventId, eventId),
        eq(schema.eventDomains.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!domain) {
    throw createDomainError("Không tìm thấy tên miền này.", 404, "DOMAIN_NOT_FOUND");
  }

  let promoteReplacementId: string | null = null;
  if (domain.isPrimary && event.status === "OPEN") {
    if (!replacementPrimary) {
      throw createDomainError(
        "Vui lòng chọn link thay thế trước khi gỡ tên miền đang làm link chính.",
        422,
        "REPLACEMENT_PRIMARY_REQUIRED"
      );
    }
    if (replacementPrimary !== "SUBDOMAIN") {
      const [candidate] = await db
        .select()
        .from(schema.eventDomains)
        .where(
          and(
            eq(schema.eventDomains.id, replacementPrimary),
            eq(schema.eventDomains.eventId, eventId),
            eq(schema.eventDomains.tenantId, tenantId),
            eq(schema.eventDomains.status, "ACTIVE")
          )
        )
        .limit(1);
      if (!candidate || candidate.id === domain.id) {
        throw createDomainError(
          "Tên miền thay thế không hợp lệ hoặc chưa sẵn sàng.",
          422,
          "INVALID_REPLACEMENT_PRIMARY"
        );
      }
      promoteReplacementId = candidate.id;
    }
  }

  // Revoke at Vercel provider BEFORE transitioning to DISABLED in DB (§17.7, API #18)
  if (domain.providerDomainId) {
    const revokeRes = await vercelAdapter.removeDomain(domain.hostname);
    if (!revokeRes.ok) {
      throw createDomainError(
        revokeRes.error || "Không thể gỡ tên miền ở nhà cung cấp SSL. Vui lòng thử lại.",
        502,
        "PROVIDER_REVOKE_FAILED"
      );
    }
  }

  const nowIso = new Date().toISOString();
  await db.transaction(async (tx) => {
    await tx
      .update(schema.eventDomains)
      .set({
        status: "DISABLED",
        isPrimary: false,
        updatedAt: nowIso,
      })
      .where(eq(schema.eventDomains.id, domain.id));

    if (promoteReplacementId) {
      await tx
        .update(schema.eventDomains)
        .set({ isPrimary: true, updatedAt: nowIso })
        .where(eq(schema.eventDomains.id, promoteReplacementId));
    }
  });

  invalidateHostCache();

  await logAudit({
    tenantId,
    actorUserId,
    action: "domain.remove",
    entityType: "event_domain",
    entityId: domain.id,
    detail: {
      hostname: domain.hostname,
      eventId,
      replacementPrimary: replacementPrimary || null,
    },
    ip,
  });

  return { success: true };
}

/**
 * Scheduled background checks for custom domains (§17.5 step 6):
 * - Non-ACTIVE domains re-checked every 15 minutes
 * - ACTIVE domains health-checked every 6 hours
 */
export async function runBackgroundDomainHealthChecks(
  adapters?: { dns?: DnsLookupAdapter; vercel?: VercelDomainsAdapter }
): Promise<{ checkedPending: number; checkedActive: number; activated: number }> {
  const now = Date.now();
  const pendingThreshold = now - 15 * 60 * 1000;
  const activeThreshold = now - 6 * 60 * 60 * 1000;

  const allDomains = await db
    .select()
    .from(schema.eventDomains)
    .where(ne(schema.eventDomains.status, "DISABLED"));

  let checkedPending = 0;
  let checkedActive = 0;
  let activated = 0;

  for (const d of allDomains) {
    const lastMs = d.lastCheckedAt ? new Date(d.lastCheckedAt).getTime() : 0;
    if (d.status === "ACTIVE") {
      if (lastMs <= activeThreshold) {
        checkedActive++;
        await verifyEventDomain(d.tenantId, d.eventId, d.id, null, null, adapters);
      }
    } else if (lastMs <= pendingThreshold) {
      checkedPending++;
      const res = await verifyEventDomain(d.tenantId, d.eventId, d.id, null, null, adapters);
      if (res.status === "ACTIVE") {
        activated++;
      }
    }
  }

  return { checkedPending, checkedActive, activated };
}
