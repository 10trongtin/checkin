/**
 * Edge-safe SaaS Tier 1 configuration & effective domain helpers (§13, §17.1–§17.6).
 * Keep this file free of database (`pg`) imports so it can run in Next.js Edge middleware.
 */

export function isSaasEnabled(): boolean {
  return process.env.SAAS_ENABLED === "true";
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
  // Single subdomain label only (no nested dots), valid slug characters
  if (!label || label.includes(".") || !/^[a-z0-9-]+$/.test(label)) {
    return null;
  }

  return label;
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
 * Resolves the effective public base URL for an event (§17.6):
 * - SaaS Tier 1 active with SAAS_ROOT_DOMAIN -> `https://<eventSlug>.<SAAS_ROOT_DOMAIN>`
 * - Otherwise -> APP_BASE_URL / fallback
 */
export function getEffectiveEventBaseUrl(
  eventSlug: string,
  fallbackBaseUrl?: string
): string {
  const rootDomain = getSaasRootDomain();
  if (isSaasEnabled() && rootDomain && eventSlug) {
    const cleanSlug = eventSlug.trim().toLowerCase();
    const protocol = rootDomain === "localhost" || rootDomain.startsWith("localhost.") ? "http" : "https";
    return `${protocol}://${cleanSlug}.${rootDomain}`;
  }

  const rawFallback = fallbackBaseUrl || process.env.APP_BASE_URL || "https://checkin.picity.vn";
  return rawFallback.replace(/\/+$/, "");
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
  fallbackBaseUrl?: string
): EffectiveEventUrls {
  const cleanSlug = eventSlug.trim().toLowerCase();
  const rootDomain = getSaasRootDomain();
  const usesSubdomain = Boolean(isSaasEnabled() && rootDomain && cleanSlug);
  const baseUrl = getEffectiveEventBaseUrl(cleanSlug, fallbackBaseUrl);

  return {
    baseUrl,
    landingUrl: usesSubdomain ? baseUrl : `${baseUrl}/e/${cleanSlug}`,
    pathLandingUrl: `${baseUrl}/e/${cleanSlug}`,
    embedUrl: `${baseUrl}/e/${cleanSlug}/embed`,
    scriptSrc: `${baseUrl}/embed.js`,
    usesSubdomain,
  };
}
