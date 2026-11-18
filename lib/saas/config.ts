/**
 * Edge-safe SaaS Tier 1 configuration & effective domain helpers (§13, §17.1–§17.6).
 * Keep this file free of database (`pg`) imports so it can run in Next.js Edge middleware.
 */

export function isSaasEnabled(): boolean {
  return process.env.SAAS_ENABLED === "true";
}

/**
 * Single source of truth for reserved event slugs (§5.1, test P2-21).
 * Shared by event creation/update validation and subdomain/path routing.
 */
export const RESERVED_EVENT_SLUGS = [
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
  "privacy",
  "forgot-password",
  "reset-password",
  "verify-email",
  "suspended",
  "features",
  "faq",
  "contact",
] as const;

const RESERVED_EVENT_SLUG_SET = new Set<string>(RESERVED_EVENT_SLUGS);

export function isReservedEventSlug(rawSlug: string | null | undefined): boolean {
  if (!rawSlug) return false;
  return RESERVED_EVENT_SLUG_SET.has(rawSlug.trim().toLowerCase());
}

export function suggestNonReservedSlug(slug: string): string {
  const clean = slug.replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "su-kien";
  return `${clean}-su-kien`;
}

/**
 * Normalizes a Host header or URL hostname (lowercase, strips protocol, path, port, trailing dot).
 */
export function normalizeHost(rawHost: string | null | undefined): string {
  if (!rawHost) return "";
  let cleaned = rawHost.trim().toLowerCase();
  if (!cleaned) return "";

  // Handle full URL if mistakenly passed
  if (cleaned.startsWith("http://") || cleaned.startsWith("https://")) {
    try {
      cleaned = new URL(cleaned).hostname.toLowerCase();
    } catch {
      // Fall through to manual stripping
    }
  }

  // Handle comma-separated x-forwarded-host by taking the first value
  if (cleaned.includes(",")) {
    cleaned = cleaned.split(",")[0].trim();
  }

  // Strip port (IPv4/hostname:port)
  const colonIdx = cleaned.indexOf(":");
  if (colonIdx !== -1 && !cleaned.startsWith("[")) {
    cleaned = cleaned.slice(0, colonIdx);
  }

  // Strip leading dots or trailing dot
  return cleaned.replace(/^\.+/, "").replace(/\.+$/, "");
}

export function getSaasRootDomain(): string | null {
  const raw = process.env.SAAS_ROOT_DOMAIN;
  if (!raw) return null;
  const normalized = normalizeHost(raw);
  return normalized || null;
}

/**
 * Dedicated sales marketing hostname (§5.1, §16 #3).
 * Defaults to `www.checkin.picity.vn`; never overlaps bare SAAS_ROOT_DOMAIN.
 */
export function getSalesDomain(): string {
  return normalizeHost(process.env.SALES_DOMAIN) || "www.checkin.picity.vn";
}

export function isSalesHost(rawHost: string | null | undefined): boolean {
  const host = normalizeHost(rawHost);
  if (!host) return false;
  const rootDomain = getSaasRootDomain();
  if (rootDomain && host === rootDomain) {
    return false;
  }
  return host === getSalesDomain();
}

export function getDomainCnameTarget(): string {
  const configured = normalizeHost(process.env.DOMAIN_CNAME_TARGET);
  if (configured) {
    return configured;
  }
  return "cname.vercel-dns.com";
}

/**
 * Returns the configured list of admin hostnames (§13 SAAS_ADMIN_HOSTS).
 * Falls back to APP_BASE_URL host + localhost when SAAS_ADMIN_HOSTS is unset.
 */
export function getAdminHosts(): string[] {
  const raw = process.env.SAAS_ADMIN_HOSTS;
  if (raw && raw.trim().length > 0) {
    const parsed = raw
      .split(",")
      .map((item) => normalizeHost(item))
      .filter(Boolean);
    if (parsed.length > 0) {
      return Array.from(new Set(parsed));
    }
  }

  const defaults: string[] = [];
  if (process.env.APP_BASE_URL) {
    const appHost = normalizeHost(process.env.APP_BASE_URL);
    if (appHost) defaults.push(appHost);
  }
  defaults.push("localhost", "127.0.0.1");
  return Array.from(new Set(defaults));
}

export function isAdminHost(rawHost: string | null | undefined): boolean {
  const host = normalizeHost(rawHost);
  if (!host) return false;
  return getAdminHosts().includes(host);
}

/**
 * Extracts single-label eventSlug when host matches `<eventSlug>.<SAAS_ROOT_DOMAIN>`.
 * Returns null if not a direct subdomain of SAAS_ROOT_DOMAIN.
 */
export function extractSubdomainSlug(rawHost: string | null | undefined): string | null {
  const rootDomain = getSaasRootDomain();
  const host = normalizeHost(rawHost);
  if (!rootDomain || !host || host === rootDomain) {
    return null;
  }

  const suffix = `.${rootDomain}`;
  if (!host.endsWith(suffix)) {
    return null;
  }

  const label = host.slice(0, host.length - suffix.length);
  // Single subdomain label only (no nested dots), valid slug characters, never a reserved slug (§5.1)
  if (!label || label.includes(".") || !/^[a-z0-9-]+$/.test(label) || isReservedEventSlug(label)) {
    return null;
  }

  return label;
}

const NON_OWNED_HOSTING_DOMAINS = [
  "vercel.app",
  "vercel.dev",
  "netlify.app",
  "pages.dev",
  "herokuapp.com",
  "onrender.com",
  "github.io",
  "fly.dev",
  "railway.app",
  "up.railway.app",
  "appspot.com",
  "web.app",
  "firebaseapp.com",
  "azurewebsites.net",
  "workers.dev",
  "glitch.me",
  "replit.app",
] as const;

/**
 * Checks whether SAAS_ROOT_DOMAIN is an operator-owned custom domain that can
 * hold wildcard DNS (`*.root`) and a wildcard TLS certificate (§17.4, §17.6).
 * Shared hosting provider domains (e.g. `*.vercel.app`) are never owned wildcard domains.
 */
export function isOwnedRootDomain(rawDomain: string | null | undefined): boolean {
  const domain = normalizeHost(rawDomain);
  if (!domain) return false;
  if (domain === "localhost" || domain === "127.0.0.1" || /^[0-9.]+$/.test(domain) || domain.includes(":")) {
    return false;
  }
  if (!domain.includes(".") || domain.startsWith(".") || domain.endsWith(".")) {
    return false;
  }
  for (const suffix of NON_OWNED_HOSTING_DOMAINS) {
    if (domain === suffix || domain.endsWith(`.${suffix}`)) {
      return false;
    }
  }
  return true;
}

export function getAppPathBaseUrl(fallbackBaseUrl?: string): string {
  const raw = process.env.APP_BASE_URL || fallbackBaseUrl || "https://checkin.picity.vn";
  return raw.replace(/\/+$/, "");
}

export function getPathLandingUrl(eventSlug: string, fallbackBaseUrl?: string): string {
  const cleanSlug = eventSlug.trim().toLowerCase();
  return `${getAppPathBaseUrl(fallbackBaseUrl)}/e/${cleanSlug}`;
}

export function isSubdomainFeasibleSync(wildcardConfigured?: boolean): boolean {
  const rootDomain = getSaasRootDomain();
  const wildcardReady =
    wildcardConfigured !== undefined
      ? wildcardConfigured
      : process.env.SAAS_WILDCARD_CONFIGURED === "true";
  return Boolean(isSaasEnabled() && isOwnedRootDomain(rootDomain) && wildcardReady);
}

/**
 * Primary admin origin for redirects from event subdomains (§17.6).
 */
export function getPrimaryAdminBaseUrl(fallbackBaseUrl?: string): string {
  const rawAdminList = process.env.SAAS_ADMIN_HOSTS;
  if (rawAdminList && rawAdminList.trim()) {
    const first = normalizeHost(rawAdminList.split(",")[0]);
    if (first) {
      const protocol = first === "localhost" || first === "127.0.0.1" ? "http" : "https";
      return `${protocol}://${first}`;
    }
  }

  if (process.env.APP_BASE_URL) {
    return process.env.APP_BASE_URL.replace(/\/+$/, "");
  }

  if (fallbackBaseUrl) {
    return fallbackBaseUrl.replace(/\/+$/, "");
  }

  return "http://localhost:3000";
}

/**
 * Resolves the effective public base URL for an event (§17.4, §17.6):
 * - Subdomain `https://<eventSlug>.<SAAS_ROOT_DOMAIN>` ONLY when SAAS_ENABLED=true,
 *   SAAS_ROOT_DOMAIN is an owned domain, AND wildcard DNS/SSL is configured
 * - Otherwise -> APP_BASE_URL / fallback (`<APP_BASE_URL>/e/[eventSlug]`)
 */
export function getEffectiveEventBaseUrl(
  eventSlug: string,
  fallbackBaseUrl?: string,
  options?: { wildcardConfigured?: boolean }
): string {
  const rootDomain = getSaasRootDomain();
  if (eventSlug && isSubdomainFeasibleSync(options?.wildcardConfigured) && rootDomain) {
    const cleanSlug = eventSlug.trim().toLowerCase();
    return `https://${cleanSlug}.${rootDomain}`;
  }

  return getAppPathBaseUrl(fallbackBaseUrl);
}

export interface EffectiveEventUrls {
  baseUrl: string;
  landingUrl: string;
  pathLandingUrl: string;
  embedUrl: string;
  scriptSrc: string;
  usesSubdomain: boolean;
}

export function getEffectiveEventUrls(
  eventSlug: string,
  fallbackBaseUrl?: string,
  options?: { wildcardConfigured?: boolean }
): EffectiveEventUrls {
  const cleanSlug = eventSlug.trim().toLowerCase();
  const usesSubdomain = Boolean(cleanSlug && isSubdomainFeasibleSync(options?.wildcardConfigured));
  const baseUrl = getEffectiveEventBaseUrl(cleanSlug, fallbackBaseUrl, options);
  const pathBase = getAppPathBaseUrl(fallbackBaseUrl);

  return {
    baseUrl,
    landingUrl: usesSubdomain ? baseUrl : `${pathBase}/e/${cleanSlug}`,
    pathLandingUrl: `${pathBase}/e/${cleanSlug}`,
    embedUrl: `${baseUrl}/e/${cleanSlug}/embed`,
    scriptSrc: `${baseUrl}/embed.js`,
    usesSubdomain,
  };
}
