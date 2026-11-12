import crypto from "crypto";

/**
 * Phone number normalization (§6.1):
 * Raw input may contain spaces, dashes, dots, or "+84" / "84".
 * Normalizes to "0xxxxxxxxx" (10 digits, starts with 0).
 * Regex after normalization: ^0[0-9]{9}$
 */
export function normalizePhone(raw: string): { valid: boolean; normalized: string } {
  if (!raw || typeof raw !== "string") {
    return { valid: false, normalized: "" };
  }

  // Remove whitespace, dashes, dots, brackets
  let cleaned = raw.replace(/[\s\-\.\(\)]/g, "");

  // Convert leading +84 or 84 to 0
  if (cleaned.startsWith("+84")) {
    cleaned = "0" + cleaned.slice(3);
  } else if (cleaned.startsWith("84") && cleaned.length === 11) {
    cleaned = "0" + cleaned.slice(2);
  }

  const isValid = /^0[0-9]{9}$/.test(cleaned);
  return {
    valid: isValid,
    normalized: cleaned,
  };
}

/**
 * Validates email format (§6.1):
 * Standard email format, max 120 chars, domain part lowercased.
 */
export function normalizeAndValidateEmail(raw: string): { valid: boolean; normalized: string } {
  if (!raw || typeof raw !== "string") {
    return { valid: false, normalized: "" };
  }

  const trimmed = raw.trim();
  if (trimmed.length > 120 || trimmed.length === 0) {
    return { valid: false, normalized: "" };
  }

  const parts = trimmed.split("@");
  if (parts.length !== 2) {
    return { valid: false, normalized: "" };
  }

  const [local, domain] = parts;
  if (!local || !domain) {
    return { valid: false, normalized: "" };
  }

  // Standard email regex
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
  const normalized = `${local}@${domain.toLowerCase()}`;

  const isValid = emailRegex.test(normalized);
  return {
    valid: isValid,
    normalized,
  };
}

/**
 * Strips HTML tags to prevent XSS (§6.1, §12.1).
 */
export function stripHtml(input: string): string {
  if (!input || typeof input !== "string") return "";
  return input.replace(/<[^>]*>/g, "").trim();
}

/**
 * Masks full name for duplicate phone response (§6.5):
 * Example: "Nguyễn Văn An" -> "Nguyễn V** A*"
 * Retains the first word (family name), masks middle words and given name.
 */
export function maskFullName(fullName: string): string {
  if (!fullName) return "***";
  const words = fullName.trim().split(/\s+/);
  if (words.length === 1) {
    const single = words[0];
    if (single.length <= 2) return `${single[0]}*`;
    return `${single[0]}${"*".repeat(single.length - 1)}`;
  }

  const firstWord = words[0];
  const maskedOthers = words.slice(1).map((w) => {
    if (w.length <= 1) return `${w}*`;
    return `${w[0]}${"*".repeat(Math.max(1, w.length - 1))}`;
  });

  return `${firstWord} ${maskedOthers.join(" ")}`;
}

/**
 * Computes SHA-256 hash of consent text (§25.9, §25.11).
 */
export function hashConsentText(text: string): string {
  return crypto.createHash("sha256").update(text.trim(), "utf8").digest("hex");
}
