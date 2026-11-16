/**
 * In-memory sliding-window rate limiter & brute-force protection (§12.2, §12.3, §15).
 */

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const rateLimitStore = new Map<string, RateLimitEntry>();

// Periodic cleanup of expired rate limit keys every 5 minutes
if (typeof setInterval !== "undefined") {
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of rateLimitStore.entries()) {
      if (entry.resetAt <= now) {
        rateLimitStore.delete(key);
      }
    }
  }, 5 * 60 * 1000);
  if (cleanupTimer.unref) cleanupTimer.unref();
}

/**
 * Checks and increments rate limit for a given key.
 * @param key Unique key, e.g. "ticket:ip:127.0.0.1"
 * @param limit Max allowed requests within window
 * @param windowSeconds Window duration in seconds
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const entry = rateLimitStore.get(key);

  if (!entry || entry.resetAt <= now) {
    const newEntry: RateLimitEntry = {
      count: 1,
      resetAt: now + windowMs,
    };
    rateLimitStore.set(key, newEntry);
    return {
      allowed: true,
      remaining: limit - 1,
      resetAt: newEntry.resetAt,
    };
  }

  entry.count += 1;
  const remaining = Math.max(0, limit - entry.count);
  const allowed = entry.count <= limit;

  return {
    allowed,
    remaining,
    resetAt: entry.resetAt,
  };
}

/**
 * Helper to get client IP from request headers.
 */
export function getClientIp(request: Request): string {
  const xForwardedFor = request.headers.get("x-forwarded-for");
  if (xForwardedFor) {
    const ip = xForwardedFor.split(",")[0].trim();
    if (ip) return ip;
  }
  const xRealIp = request.headers.get("x-real-ip");
  if (xRealIp) return xRealIp.trim();

  return "127.0.0.1";
}

/**
 * Checks whether the IP is explicitly allowlisted via RATE_LIMIT_ALLOWLIST (Staging load tests only).
 * Empty by default -> strict rate limiting everywhere in production (§15).
 */
export function isRateLimitAllowlistedIp(ip: string): boolean {
  const raw = (process.env.RATE_LIMIT_ALLOWLIST || "").trim();
  if (!raw || !ip) return false;
  const allowlist = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return allowlist.includes(ip.trim());
}

// -----------------------------------------------------------------------------
// Brute-force Login Protection (§12.3)
// 5 failed login attempts locks account temporarily for 15 minutes.
// -----------------------------------------------------------------------------

interface FailedLoginEntry {
  attempts: number;
  lockUntil?: number;
}

const failedLoginStore = new Map<string, FailedLoginEntry>();

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

/**
 * Checks if an account identifier is currently locked out.
 */
export function isAccountLocked(identifier: string): { locked: boolean; unlockAt?: Date } {
  const entry = failedLoginStore.get(identifier.toLowerCase());
  if (!entry) return { locked: false };

  const now = Date.now();
  if (entry.lockUntil && entry.lockUntil > now) {
    return { locked: true, unlockAt: new Date(entry.lockUntil) };
  }

  // If lockout expired, reset
  if (entry.lockUntil && entry.lockUntil <= now) {
    failedLoginStore.delete(identifier.toLowerCase());
  }

  return { locked: false };
}

/**
 * Records a failed login attempt for an identifier.
 */
export function recordFailedLogin(
  identifier: string
): { locked: boolean; attemptsLeft: number; unlockAt?: Date } {
  const key = identifier.toLowerCase();
  const now = Date.now();
  const entry = failedLoginStore.get(key) || { attempts: 0 };

  entry.attempts += 1;

  if (entry.attempts >= MAX_FAILED_ATTEMPTS) {
    entry.lockUntil = now + LOCKOUT_DURATION_MS;
    failedLoginStore.set(key, entry);
    return {
      locked: true,
      attemptsLeft: 0,
      unlockAt: new Date(entry.lockUntil),
    };
  }

  failedLoginStore.set(key, entry);
  return {
    locked: false,
    attemptsLeft: Math.max(0, MAX_FAILED_ATTEMPTS - entry.attempts),
  };
}

/**
 * Resets failed login attempts after a successful authentication.
 */
export function resetFailedLogins(identifier: string): void {
  failedLoginStore.delete(identifier.toLowerCase());
}

/**
 * Resets the in-memory rate limit store (useful for test isolation).
 */
export function resetRateLimitStore(): void {
  rateLimitStore.clear();
  failedLoginStore.clear();
}
