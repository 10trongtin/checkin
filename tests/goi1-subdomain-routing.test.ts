import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { NextRequest } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { middleware, invalidateEdgeHostCache } from "@/middleware";
import { invalidateHostCache, resolveHostTarget } from "@/lib/saas/host";
import { getEffectiveEventDomainInfo } from "@/lib/saas/domains";
import {
  getEffectiveEventUrls,
  isOwnedRootDomain,
} from "@/lib/saas/config";
import {
  getSystemSettings,
  invalidateSystemSettingsCache,
  updateSystemSettings,
} from "@/lib/super/system-settings";
import { getAdminEvent, listAdminEvents } from "@/lib/admin/events";
import { buildQrPayload } from "@/lib/ticket/qr";
import { signTicket, verifyTicketSignature } from "@/lib/ticket/crypto";
import { GET as publicResolveHostGet } from "@/app/api/public/resolve-host/route";
import { GET as embedGet } from "@/app/api/admin/events/[id]/embed/route";
import { PATCH as superSettingsPatch } from "@/app/api/super/settings/route";
import { GET as ticketApiGet } from "@/app/api/public/tickets/[ticketCode]/route";

function makeReq(
  url: string,
  options: { method?: string; body?: any; headers?: Record<string, string> } = {}
): NextRequest {
  const init: RequestInit = {
    method: options.method || "GET",
    headers: options.headers || {},
  };
  if (options.body !== undefined) {
    init.body = JSON.stringify(options.body);
    (init.headers as Record<string, string>)["content-type"] = "application/json";
  }
  return new NextRequest(url, init as any);
}

describe("Gói 1 — Link Subdomain & Path Fallback (§17.4, §17.6, §15★)", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  let superAdminId: string;
  let tenantId: string;
  let tenantAdminId: string;
  let eventId: string;
  let eventSlug: string;
  let ticketCode: string;
  let ticketSig: string;
  let origWildcard = false;

  const createdTenantIds: string[] = [];
  const createdUserIds: string[] = [];

  const origSaasEnabled = process.env.SAAS_ENABLED;
  const origAppBase = process.env.APP_BASE_URL;
  const origRoot = process.env.SAAS_ROOT_DOMAIN;
  const origAdminHosts = process.env.SAAS_ADMIN_HOSTS;
  const origWildcardEnv = process.env.SAAS_WILDCARD_CONFIGURED;
  const origHeaderBypass = process.env.ALLOW_HEADER_AUTH_BYPASS_FOR_TESTS;

  beforeAll(async () => {
    process.env.SAAS_ENABLED = "true";
    process.env.APP_BASE_URL = "https://checkin-one-beta.vercel.app";
    process.env.SAAS_ROOT_DOMAIN = "checkin-one-beta.vercel.app";
    process.env.SAAS_ADMIN_HOSTS = "checkin-one-beta.vercel.app";
    process.env.SAAS_WILDCARD_CONFIGURED = "false";
    process.env.ALLOW_HEADER_AUTH_BYPASS_FOR_TESTS = "true";
    invalidateHostCache();
    invalidateEdgeHostCache();
    invalidateSystemSettingsCache();

    origWildcard = (await getSystemSettings()).saas.wildcardSubdomainConfigured;

    const [sa] = await db
      .insert(schema.users)
      .values({
        tenantId: null,
        name: `Super Goi1 ${suffix}`,
        email: `super-g1-${suffix}@picity.vn`,
        role: "SUPER_ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    superAdminId = sa.id;
    createdUserIds.push(sa.id);

    const [tenant] = await db
      .insert(schema.tenants)
      .values({
        name: `Tenant Goi1 ${suffix}`,
        slug: `goi1-${suffix}`,
        status: "ACTIVE",
        plan: "STANDARD",
        planKey: "STANDARD",
        contactName: "Contact G1",
        contactPhone: "0901234567",
        contactEmail: `contact-g1-${suffix}@example.vn`,
        createdBy: superAdminId,
      })
      .returning();
    tenantId = tenant.id;
    createdTenantIds.push(tenant.id);

    const [tAdmin] = await db
      .insert(schema.users)
      .values({
        tenantId,
        name: `Admin Goi1 ${suffix}`,
        email: `admin-g1-${suffix}@example.vn`,
        role: "ADMIN",
        isActive: true,
        inviteState: "ACCEPTED",
      })
      .returning();
    tenantAdminId = tAdmin.id;
    createdUserIds.push(tAdmin.id);

    eventSlug = `skyzen-g1-${suffix}`;
    const now = new Date();
    const [ev] = await db
      .insert(schema.events)
      .values({
        tenantId,
        name: `Skyzen Gói 1 ${suffix}`,
        slug: eventSlug,
        status: "OPEN",
        startsAt: now.toISOString(),
        endsAt: new Date(now.getTime() + 4 * 60 * 60 * 1000).toISOString(),
        registrationDeadline: new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString(),
        location: "TP.HCM",
        createdBy: tenantAdminId,
      })
      .returning();
    eventId = ev.id;

    const [ag] = await db
      .insert(schema.agencies)
      .values({ tenantId, eventId, name: "Sàn Trung Tâm" })
      .returning();
    const [at] = await db
      .insert(schema.attendeeTypes)
      .values({
        tenantId,
        eventId,
        name: "Khách",
        code: `KH-${suffix.slice(-4)}`,
        colorHex: "#0A2969",
      })
      .returning();

    ticketCode = `G1-${Math.floor(100000 + Math.random() * 899999)}`;
    ticketSig = signTicket(ticketCode, eventId);
    await db.insert(schema.registrations).values({
      tenantId,
      eventId,
      agencyId: ag.id,
      attendeeTypeId: at.id,
      fullName: "Nguyễn Gói 1",
      phone: "0909888777",
      email: `guest-g1-${suffix}@example.vn`,
      status: "REGISTERED",
      ticketCode,
      ticketSignature: ticketSig,
    });
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await updateSystemSettings(superAdminId, {
      saas: { wildcardSubdomainConfigured: origWildcard },
    }).catch(() => {});

    process.env.SAAS_ENABLED = origSaasEnabled;
    process.env.APP_BASE_URL = origAppBase;
    process.env.SAAS_ROOT_DOMAIN = origRoot;
    process.env.SAAS_ADMIN_HOSTS = origAdminHosts;
    process.env.SAAS_WILDCARD_CONFIGURED = origWildcardEnv;
    process.env.ALLOW_HEADER_AUTH_BYPASS_FOR_TESTS = origHeaderBypass;
    invalidateHostCache();
    invalidateEdgeHostCache();
    invalidateSystemSettingsCache();

    if (createdTenantIds.length > 0) {
      await db.delete(schema.registrations).where(inArray(schema.registrations.tenantId, createdTenantIds));
      await db.delete(schema.attendeeTypes).where(inArray(schema.attendeeTypes.tenantId, createdTenantIds));
      await db.delete(schema.agencies).where(inArray(schema.agencies.tenantId, createdTenantIds));
      await db.delete(schema.events).where(inArray(schema.events.tenantId, createdTenantIds));
      await db.delete(schema.auditLogs).where(inArray(schema.auditLogs.tenantId, createdTenantIds));
      await db.delete(schema.users).where(inArray(schema.users.tenantId, createdTenantIds));
      await db.delete(schema.tenants).where(inArray(schema.tenants.id, createdTenantIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(schema.auditLogs).where(inArray(schema.auditLogs.actorUserId, createdUserIds));
      await db.delete(schema.users).where(inArray(schema.users.id, createdUserIds));
    }
  });

  it("never generates subdomain links when SAAS_ROOT_DOMAIN is *.vercel.app across Admin, QR, Email base, Embed & Ticket", async () => {
    expect(isOwnedRootDomain("checkin-one-beta.vercel.app")).toBe(false);

    // Even if wildcard checkbox was checked by mistake, *.vercel.app stays unowned
    await updateSystemSettings(superAdminId, {
      saas: { wildcardSubdomainConfigured: true },
    });

    const eff = await getEffectiveEventDomainInfo(eventId, eventSlug);
    expect(eff.usesSubdomain).toBe(false);
    expect(eff.baseUrl).toBe("https://checkin-one-beta.vercel.app");
    expect(eff.landingUrl).toBe(`https://checkin-one-beta.vercel.app/e/${eventSlug}`);
    expect(eff.embedUrl).toBe(`https://checkin-one-beta.vercel.app/e/${eventSlug}/embed`);
    expect(eff.scriptSrc).toBe("https://checkin-one-beta.vercel.app/embed.js");

    // Admin list & detail return the path landing URL
    const adminList = await listAdminEvents(tenantId);
    expect(adminList[0].effectiveUrls.landingUrl).toBe(
      `https://checkin-one-beta.vercel.app/e/${eventSlug}`
    );
    const adminDetail = await getAdminEvent(tenantId, eventId);
    expect(adminDetail?.effectiveUrls.landingUrl).toBe(
      `https://checkin-one-beta.vercel.app/e/${eventSlug}`
    );

    // QR uses APP_BASE_URL, not subdomain
    const qr = buildQrPayload({ ticketCode, signature: ticketSig, domain: eff.baseUrl });
    expect(qr.startsWith("https://checkin-one-beta.vercel.app/checkin/verify?")).toBe(true);

    // Embed API #32 uses APP_BASE_URL, not subdomain
    const embedRes = await embedGet(
      makeReq(`https://checkin-one-beta.vercel.app/api/admin/events/${eventId}/embed`, {
        headers: { "x-user-id": tenantAdminId, "x-tenant-id": tenantId },
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    const embedJson = await embedRes.json();
    expect(embedJson.usesSubdomain).toBe(false);
    expect(embedJson.iframeSnippet).toContain(`https://checkin-one-beta.vercel.app/e/${eventSlug}/embed`);
    expect(embedJson.scriptSnippet).toContain("https://checkin-one-beta.vercel.app/embed.js");

    // Ticket page API works cleanly on APP_BASE_URL
    const ticketRes = await ticketApiGet(
      makeReq(`https://checkin-one-beta.vercel.app/api/public/tickets/${ticketCode}`, {
        headers: { host: "checkin-one-beta.vercel.app" },
      }),
      { params: Promise.resolve({ ticketCode }) }
    );
    expect(ticketRes.status).toBe(200);
  });

  it("301 redirects infeasible subdomain to path link, and activates subdomain seamlessly for existing events & tickets when owned root + wildcard ready", async () => {
    process.env.SAAS_ROOT_DOMAIN = "checkin.picity.vn";
    expect(isOwnedRootDomain("checkin.picity.vn")).toBe(true);

    // Toggle wildcard off via API #33
    const offRes = await superSettingsPatch(
      makeReq("https://checkin-one-beta.vercel.app/api/super/settings", {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { saas: { wildcardSubdomainConfigured: false } },
      })
    );
    expect(offRes.status).toBe(200);
    expect((await offRes.json()).settings.saas.subdomainActive).toBe(false);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.includes("/api/public/resolve-host")) {
        return await publicResolveHostGet(new NextRequest(urlStr, init as any));
      }
      return new Response(null, { status: 404 });
    });

    // Request to infeasible subdomain -> 301 redirect to path URL
    const infeasibleTicketReq = makeReq(`https://${eventSlug}.checkin.picity.vn/t/${ticketCode}`, {
      headers: { host: `${eventSlug}.checkin.picity.vn` },
    });
    const infeasibleRes = await middleware(infeasibleTicketReq);
    expect(infeasibleRes.status).toBe(301);
    expect(infeasibleRes.headers.get("location")).toBe(
      `https://checkin-one-beta.vercel.app/t/${ticketCode}`
    );

    // Now operator enables wildcard DNS+SSL via API #33 WITHOUT recreating event or reissuing ticket
    const onRes = await superSettingsPatch(
      makeReq("https://checkin-one-beta.vercel.app/api/super/settings", {
        method: "PATCH",
        headers: { "x-user-id": superAdminId },
        body: { saas: { wildcardSubdomainConfigured: true } },
      })
    );
    expect(onRes.status).toBe(200);
    expect((await onRes.json()).settings.saas.subdomainActive).toBe(true);

    const effAfter = await getEffectiveEventDomainInfo(eventId, eventSlug);
    expect(effAfter.usesSubdomain).toBe(true);
    expect(effAfter.landingUrl).toBe(`https://${eventSlug}.checkin.picity.vn`);
    expect(effAfter.embedUrl).toBe(`https://${eventSlug}.checkin.picity.vn/e/${eventSlug}/embed`);
    expect(effAfter.scriptSrc).toBe(`https://${eventSlug}.checkin.picity.vn/embed.js`);
    expect(getEffectiveEventUrls(eventSlug, undefined, { wildcardConfigured: true }).landingUrl).toBe(
      `https://${eventSlug}.checkin.picity.vn`
    );

    // Middleware resolves active subdomain (no 301 redirect) and previously issued ticket still verifies valid
    const hostResolved = await resolveHostTarget(`${eventSlug}.checkin.picity.vn`);
    expect(hostResolved.kind).toBe("EVENT_SUBDOMAIN");
    expect(verifyTicketSignature(ticketCode, eventId, ticketSig)).toBe(true);
  });
});
