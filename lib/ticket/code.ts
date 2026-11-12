import crypto from "crypto";

/**
 * Ticket Code Charset (§7.1):
 * [A-Z, 2-9] excluding ambiguous characters `0, O, 1, I, L`.
 * Resulting 31 distinct characters.
 */
export const TICKET_CHARSET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const DEFAULT_TICKET_PREFIX = "PCT";
export const RANDOM_PART_LENGTH = 6;

/**
 * Generates a cryptographically secure random ticket code (§7.1).
 * Format: `<PREFIX>-<RANDOM>` (e.g. `PCT-8K2F9A`).
 *
 * Uses `crypto.randomInt` (CSPRNG), never `Math.random()`.
 */
export function generateTicketCode(prefix: string = DEFAULT_TICKET_PREFIX): string {
  const cleanPrefix = (prefix || DEFAULT_TICKET_PREFIX).toUpperCase().trim();
  const chars: string[] = [];

  for (let i = 0; i < RANDOM_PART_LENGTH; i++) {
    const randomIndex = crypto.randomInt(0, TICKET_CHARSET.length);
    chars.push(TICKET_CHARSET[randomIndex]);
  }

  return `${cleanPrefix}-${chars.join("")}`;
}

/**
 * Validates whether a string matches the ticket code format.
 */
export function isValidTicketCodeFormat(code: string, prefix?: string): boolean {
  if (!code || typeof code !== "string") return false;

  const parts = code.trim().split("-");
  if (parts.length !== 2) return false;

  const [codePrefix, randomPart] = parts;

  // If a specific prefix is required, compare case-insensitively
  if (prefix && codePrefix.toUpperCase() !== prefix.toUpperCase()) {
    return false;
  }

  // Prefix must be 2 to 5 alphanumeric characters
  if (!/^[A-Z0-9]{2,5}$/i.test(codePrefix)) {
    return false;
  }

  // Random part must be exactly 6 characters from TICKET_CHARSET
  if (randomPart.length !== RANDOM_PART_LENGTH) {
    return false;
  }

  for (const c of randomPart.toUpperCase()) {
    if (!TICKET_CHARSET.includes(c)) {
      return false;
    }
  }

  return true;
}

/**
 * Generates a unique ticket code with collision retry (§7.1).
 * Retries up to `maxAttempts` (default 5) before throwing an error.
 */
export async function generateUniqueTicketCode(
  checkExists: (candidate: string) => Promise<boolean>,
  prefix: string = DEFAULT_TICKET_PREFIX,
  maxAttempts: number = 5
): Promise<string> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const candidate = generateTicketCode(prefix);
    const exists = await checkExists(candidate);
    if (!exists) {
      return candidate;
    }
  }
  throw new Error(`Failed to generate unique ticket code after ${maxAttempts} attempts`);
}
