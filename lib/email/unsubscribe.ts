import crypto from "node:crypto";
import { normalizeEmailAddress } from "./suppressions";

export interface UnsubscribeTokenPayload {
  tenantId: string;
  eventId?: string;
  email: string;
  registrationId?: string;
}

function getUnsubscribeSigningSecret(): string | null {
  const secret =
    process.env.TICKET_SIGNING_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    null;
  if (secret) return secret;
  if (process.env.NODE_ENV === "test") {
    return "test-unsubscribe-signing-secret-at-least-32-chars!!";
  }
  return null;
}

function signPayloadEncoded(encoded: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`unsub:${encoded}`, "utf8")
    .digest("base64url");
}

/**
 * Signs an opaque unsubscribe token so raw email addresses NEVER appear in URL query strings (§9.2, C.8).
 */
export function createUnsubscribeToken(params: UnsubscribeTokenPayload): string | null {
  const secret = getUnsubscribeSigningSecret();
  const cleanEmail = normalizeEmailAddress(params.email);
  if (!secret || !params.tenantId || !cleanEmail.includes("@")) return null;

  const encoded = Buffer.from(
    JSON.stringify({
      t: params.tenantId,
      e: params.eventId || "",
      m: cleanEmail,
      r: params.registrationId || "",
      iat: Date.now(),
    }),
    "utf8"
  ).toString("base64url");

  const sig = signPayloadEncoded(encoded, secret);
  return `${encoded}.${sig}`;
}

export function verifyUnsubscribeToken(token: string | null | undefined): UnsubscribeTokenPayload | null {
  const raw = String(token || "").trim();
  const dotIdx = raw.lastIndexOf(".");
  if (dotIdx <= 0) return null;

  const secret = getUnsubscribeSigningSecret();
  if (!secret) return null;

  const encoded = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = signPayloadEncoded(encoded, secret);
  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    const cleanEmail = normalizeEmailAddress(parsed?.m);
    const tenantId = typeof parsed?.t === "string" ? parsed.t.trim() : "";
    if (!tenantId || !cleanEmail.includes("@")) return null;
    return {
      tenantId,
      eventId: typeof parsed?.e === "string" && parsed.e ? parsed.e : undefined,
      email: cleanEmail,
      registrationId: typeof parsed?.r === "string" && parsed.r ? parsed.r : undefined,
    };
  } catch {
    return null;
  }
}
