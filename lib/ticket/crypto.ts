import crypto from "crypto";

const MIN_SECRET_LENGTH = 32;

/**
 * Retrieves the ticket signing secret from environment (§7.2, §13).
 */
export function getTicketSigningSecret(): string {
  const secret = process.env.TICKET_SIGNING_SECRET;
  if (!secret) {
    throw new Error("TICKET_SIGNING_SECRET environment variable is missing");
  }
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `TICKET_SIGNING_SECRET must be at least ${MIN_SECRET_LENGTH} characters long (§7.2)`
    );
  }
  return secret;
}

/**
 * Computes HMAC-SHA256 signature for a ticket (§7.2):
 * message = ticketCode + "." + eventId
 * signature = Base64URL( HMAC-SHA256( key, message ) )[0..32 ký tự]
 */
export function signTicket(
  ticketCode: string,
  eventId: string,
  secretKey?: string
): string {
  if (!ticketCode || !eventId) {
    throw new Error("ticketCode and eventId are required for signing");
  }

  const secret = secretKey || getTicketSigningSecret();
  const message = `${ticketCode.trim()}.${eventId.trim()}`;

  const hmac = crypto.createHmac("sha256", secret);
  hmac.update(message, "utf8");

  // Base64URL format without padding, sliced to first 32 characters (§7.2)
  const base64UrlSignature = hmac
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")
    .slice(0, 32);

  return base64UrlSignature;
}

/**
 * Verifies a ticket's HMAC signature using timing-safe comparison (§7.2).
 * Returns true if valid, false if signature is incorrect or tampered.
 */
export function verifyTicketSignature(
  ticketCode: string,
  eventId: string,
  providedSignature: string,
  secretKey?: string
): boolean {
  if (!ticketCode || !eventId || !providedSignature) {
    return false;
  }

  try {
    const expectedSignature = signTicket(ticketCode, eventId, secretKey);

    const providedBuffer = Buffer.from(providedSignature, "utf8");
    const expectedBuffer = Buffer.from(expectedSignature, "utf8");

    // Timing-safe comparison requires equal buffer lengths
    if (providedBuffer.length !== expectedBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(providedBuffer, expectedBuffer);
  } catch {
    return false;
  }
}
