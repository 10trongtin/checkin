import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { and, eq, ne } from "drizzle-orm";
import {
  isSaasEnabled,
  isAdminHost,
  isSalesHost,
  normalizeHost,
  extractSubdomainSlug,
  getAppPathBaseUrl,
} from "./config";
import { isBillingEnabled } from "@/lib/billing/config";
import { isWildcardSubdomainReady } from "@/lib/super/system-settings";

export * from "./config";

export type HostKind =
  | "ADMIN_HOST"
  | "SALES_HOST"
  | "EVENT_SUBDOMAIN"
  | "INFEASIBLE_EVENT_SUBDOMAIN"
  | "EVENT_CUSTOM_DOMAIN"
  | "DOMAIN_CONFIGURING"
  | "UNKNOWN_HOST";

export interface ResolvedHostTarget {
  kind: HostKind;
  saasEnabled: boolean;
  host: string;
  tenantId: string | null;
  tenantSlug: string | null;
  tenantStatus: "ACTIVE" | "SUSPENDED" | null;
  eventId: string | null;
  eventSlug: string | null;
  domainId?: string | null;
  isPrimaryCustomDomain?: boolean;
  fallbackBaseUrl?: string | null;
}

const HOST_CACHE_TTL_MS = 60_000; // <= 60s per §17.5

interface CachedHostEntry {
  value: ResolvedHostTarget;
  expiresAt: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __hostResolutionCache: Map<string, CachedHostEntry> | undefined;
}

function getCacheStore(): Map<string, CachedHostEntry> {
  if (!global.__hostResolutionCache) {
    global.__hostResolutionCache = new Map();
  }
  return global.__hostResolutionCache;
}

/**
 * Invalidates cached host lookups immediately when tenants or events change (§17.5, §17.8).
 */
export function invalidateHostCache(eventSlug?: string): void {
  const cache = getCacheStore();
  if (!eventSlug) {
    cache.clear();
    return;
  }

  const targetPrefix = `${eventSlug.trim().toLowerCase()}.`;
  for (const key of cache.keys()) {
    if (key.startsWith(targetPrefix)) {
      cache.delete(key);
    }
  }
}

/**
 * Resolves incoming Host header into admin host, event subdomain, or unknown host (§17.4, §19.4.1).
 */
export async function resolveHostTarget(
  rawHost: string | null | undefined
): Promise<ResolvedHostTarget> {
  const host = normalizeHost(rawHost);
  const saasEnabled = isSaasEnabled();

  if (isBillingEnabled() && isSalesHost(host)) {
    return {
      kind: "SALES_HOST",
      saasEnabled,
      host,
      tenantId: null,
      tenantSlug: null,
      tenantStatus: null,
      eventId: null,
      eventSlug: null,
    };
  }

  if (!saasEnabled) {
    return {
      kind: "ADMIN_HOST",
      saasEnabled: false,
      host,
      tenantId: null,
      tenantSlug: null,
      tenantStatus: null,
      eventId: null,
      eventSlug: null,
    };
  }

  if (!host) {
    return {
      kind: "UNKNOWN_HOST",
      saasEnabled: true,
      host: "",
      tenantId: null,
      tenantSlug: null,
      tenantStatus: null,
      eventId: null,
      eventSlug: null,
    };
  }

  if (isAdminHost(host)) {
    return {
      kind: "ADMIN_HOST",
      saasEnabled: true,
      host,
      tenantId: null,
      tenantSlug: null,
      tenantStatus: null,
      eventId: null,
      eventSlug: null,
    };
  }

  const cache = getCacheStore();
  const cached = cache.get(host);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const slug = extractSubdomainSlug(host);
  if (slug) {
    const rows = await db
      .select({
        eventId: schema.events.id,
        eventSlug: schema.events.slug,
        tenantId: schema.tenants.id,
        tenantSlug: schema.tenants.slug,
        tenantStatus: schema.tenants.status,
      })
      .from(schema.events)
      .innerJoin(schema.tenants, eq(schema.events.tenantId, schema.tenants.id))
      .where(and(eq(schema.events.slug, slug), ne(schema.events.status, "DELETED")))
      .limit(1);

    if (rows.length > 0) {
      const row = rows[0];
      const wildcardReady = await isWildcardSubdomainReady();
      const resolved: ResolvedHostTarget = wildcardReady
        ? {
            kind: "EVENT_SUBDOMAIN",
            saasEnabled: true,
            host,
            tenantId: row.tenantId,
            tenantSlug: row.tenantSlug,
            tenantStatus: row.tenantStatus as "ACTIVE" | "SUSPENDED",
            eventId: row.eventId,
            eventSlug: row.eventSlug,
          }
        : {
            kind: "INFEASIBLE_EVENT_SUBDOMAIN",
            saasEnabled: true,
            host,
            tenantId: row.tenantId,
            tenantSlug: row.tenantSlug,
            tenantStatus: row.tenantStatus as "ACTIVE" | "SUSPENDED",
            eventId: row.eventId,
            eventSlug: row.eventSlug,
            fallbackBaseUrl: getAppPathBaseUrl(),
          };
      cache.set(host, {
        value: resolved,
        expiresAt: Date.now() + HOST_CACHE_TTL_MS,
      });
      return resolved;
    }
  }

  // Custom domain lookup (§17.5: exact host first, strip www. ONLY if non-www record exists)
  const findCustomDomainRow = async (candidateHost: string) => {
    const [row] = await db
      .select({
        domainId: schema.eventDomains.id,
        domainStatus: schema.eventDomains.status,
        isPrimary: schema.eventDomains.isPrimary,
        eventId: schema.events.id,
        eventSlug: schema.events.slug,
        tenantId: schema.tenants.id,
        tenantSlug: schema.tenants.slug,
        tenantStatus: schema.tenants.status,
      })
      .from(schema.eventDomains)
      .innerJoin(schema.events, eq(schema.eventDomains.eventId, schema.events.id))
      .innerJoin(schema.tenants, eq(schema.eventDomains.tenantId, schema.tenants.id))
      .where(
        and(
          eq(schema.eventDomains.hostname, candidateHost),
          ne(schema.eventDomains.status, "DISABLED"),
          ne(schema.events.status, "DELETED")
        )
      )
      .limit(1);
    return row;
  };

  let customRow = await findCustomDomainRow(host);
  if (!customRow && host.startsWith("www.")) {
    customRow = await findCustomDomainRow(host.slice(4));
  }

  if (customRow) {
    if (customRow.domainStatus === "ACTIVE") {
      const resolved: ResolvedHostTarget = {
        kind: "EVENT_CUSTOM_DOMAIN",
        saasEnabled: true,
        host,
        tenantId: customRow.tenantId,
        tenantSlug: customRow.tenantSlug,
        tenantStatus: customRow.tenantStatus as "ACTIVE" | "SUSPENDED",
        eventId: customRow.eventId,
        eventSlug: customRow.eventSlug,
        domainId: customRow.domainId,
        isPrimaryCustomDomain: customRow.isPrimary,
      };
      cache.set(host, {
        value: resolved,
        expiresAt: Date.now() + HOST_CACHE_TTL_MS,
      });
      return resolved;
    }

    // Non-ACTIVE custom domain returns neutral state without leaking tenant/event (§17.5)
    const configuring: ResolvedHostTarget = {
      kind: "DOMAIN_CONFIGURING",
      saasEnabled: true,
      host,
      tenantId: null,
      tenantSlug: null,
      tenantStatus: null,
      eventId: null,
      eventSlug: null,
    };
    cache.set(host, {
      value: configuring,
      expiresAt: Date.now() + 10_000,
    });
    return configuring;
  }

  const unknown: ResolvedHostTarget = {
    kind: "UNKNOWN_HOST",
    saasEnabled: true,
    host,
    tenantId: null,
    tenantSlug: null,
    tenantStatus: null,
    eventId: null,
    eventSlug: null,
  };
  cache.set(host, {
    value: unknown,
    expiresAt: Date.now() + 10_000, // Shorter cache for negative misses
  });
  return unknown;
}

/**
 * Checks whether an incoming request host permits accessing an event or ticket (§12.6, §17.4).
 */
export async function assertHostAllowsEvent(
  rawHost: string | null | undefined,
  eventId: string,
  eventSlug: string,
  tenantId: string,
  prefetchedTenantStatus?: string | null
): Promise<{ allowed: boolean; suspended: boolean; unknownHost: boolean }> {
  if (!isSaasEnabled()) {
    const [tenant] = await db
      .select({ status: schema.tenants.status })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId))
      .limit(1);
    return {
      allowed: true,
      suspended: tenant?.status === "SUSPENDED",
      unknownHost: false,
    };
  }

  const target = await resolveHostTarget(rawHost);
  if (target.kind === "UNKNOWN_HOST" || target.kind === "DOMAIN_CONFIGURING") {
    return { allowed: false, suspended: false, unknownHost: true };
  }

  if (
    target.kind === "EVENT_SUBDOMAIN" ||
    target.kind === "EVENT_CUSTOM_DOMAIN" ||
    target.kind === "INFEASIBLE_EVENT_SUBDOMAIN"
  ) {
    if (target.eventId !== eventId || target.eventSlug !== eventSlug || target.tenantId !== tenantId) {
      return { allowed: false, suspended: false, unknownHost: false };
    }
    return {
      allowed: true,
      suspended: target.tenantStatus === "SUSPENDED",
      unknownHost: false,
    };
  }

  // ADMIN_HOST: check tenant status directly (reuse prefetched status when provided)
  let status = prefetchedTenantStatus ?? null;
  if (!status) {
    const [tenant] = await db
      .select({ status: schema.tenants.status })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId))
      .limit(1);
    status = tenant?.status ?? null;
  }

  return {
    allowed: true,
    suspended: status === "SUSPENDED",
    unknownHost: false,
  };
}
