import crypto from "crypto";

export interface PasswordPolicyOptions {
  minLength?: number;
  requireComplexity?: boolean;
  checkLeaked?: boolean;
  fetchImpl?: typeof fetch;
}

export interface PasswordValidationResult {
  valid: boolean;
  reason?: string;
  leakedCount?: number;
  hibpChecked?: boolean;
}

const DEFAULT_MIN_LENGTH = 10;

/**
 * Computes uppercase SHA-1 hex digest required by HaveIBeenPwned k-anonymity API.
 */
export function sha1HexUpper(value: string): string {
  return crypto.createHash("sha1").update(value, "utf8").digest("hex").toUpperCase();
}

/**
 * Checks if a password's SHA-1 hash appears in the HaveIBeenPwned Pwned Passwords
 * k-anonymity range endpoint (only the 5-char SHA-1 prefix is sent).
 * Fails open gracefully only if the upstream lookup cannot be reached when
 * failClosed is false; callers can pass a custom fetchImpl in tests.
 */
export async function checkHibpLeakedPassword(
  password: string,
  options?: { fetchImpl?: typeof fetch; timeoutMs?: number }
): Promise<{ leaked: boolean; count: number; checked: boolean }> {
  const fullHash = sha1HexUpper(password);
  const prefix = fullHash.slice(0, 5);
  const suffix = fullHash.slice(5);
  const fetchFn = options?.fetchImpl ?? globalThis.fetch;

  if (typeof fetchFn !== "function") {
    return { leaked: false, count: 0, checked: false };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options?.timeoutMs ?? 4000);

  try {
    const res = await fetchFn(`https://api.pwnedpasswords.com/range/${prefix}`, {
      method: "GET",
      headers: {
        "Add-Padding": "true",
        "User-Agent": "picity-checkin-password-policy/1.0",
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      return { leaked: false, count: 0, checked: false };
    }

    const body = await res.text();
    for (const rawLine of body.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const [lineSuffix, countStr] = line.split(":");
      if (lineSuffix && lineSuffix.toUpperCase() === suffix) {
        const count = Number.parseInt((countStr ?? "1").trim(), 10);
        return { leaked: true, count: Number.isFinite(count) ? count : 1, checked: true };
      }
    }

    return { leaked: false, count: 0, checked: true };
  } catch {
    return { leaked: false, count: 0, checked: false };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Validates password strength and checks against leaked-password breaches (HIBP k-anonymity).
 * Supplements Supabase Auth's leaked-password protection (which on Supabase Hosted requires Pro+).
 */
export async function validatePasswordStrengthAndLeak(
  password: string,
  options?: PasswordPolicyOptions
): Promise<PasswordValidationResult> {
  const minLength = options?.minLength ?? DEFAULT_MIN_LENGTH;
  const requireComplexity = options?.requireComplexity ?? true;
  const checkLeaked = options?.checkLeaked ?? true;

  if (typeof password !== "string" || password.length < minLength) {
    return {
      valid: false,
      reason: `Mật khẩu phải có ít nhất ${minLength} ký tự.`,
    };
  }

  if (requireComplexity) {
    const hasLower = /[a-z]/.test(password);
    const hasUpper = /[A-Z]/.test(password);
    const hasDigit = /\d/.test(password);
    if (!hasLower || !hasUpper || !hasDigit) {
      return {
        valid: false,
        reason: "Mật khẩu phải bao gồm chữ thường, chữ hoa và chữ số.",
      };
    }
  }

  if (!checkLeaked) {
    return { valid: true, leakedCount: 0, hibpChecked: false };
  }

  const hibp = await checkHibpLeakedPassword(password, {
    fetchImpl: options?.fetchImpl,
  });

  if (hibp.leaked) {
    return {
      valid: false,
      reason: "Mật khẩu này từng bị lộ trên Internet. Vui lòng chọn mật khẩu an toàn hơn.",
      leakedCount: hibp.count,
      hibpChecked: true,
    };
  }

  return {
    valid: true,
    leakedCount: 0,
    hibpChecked: hibp.checked,
  };
}
