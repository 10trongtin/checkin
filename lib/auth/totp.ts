import crypto from "crypto";
import QRCode from "qrcode";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const DEFAULT_U6_DEPLOYED_AT = "2026-11-18T00:00:00.000Z";
const GRACE_DAYS = 7;

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(str: string): Buffer {
  const cleaned = str.toUpperCase().replace(/=+$/, "").replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(numBytes = 20): string {
  return base32Encode(crypto.randomBytes(numBytes));
}

export function buildOtpAuthUri(
  email: string,
  secret: string,
  issuer = "Check-in sự kiện"
): string {
  const label = encodeURIComponent(`${issuer}:${email}`);
  const iss = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${iss}&algorithm=SHA1&digits=6&period=30`;
}

export async function generateOtpQrDataUrl(otpauthUri: string): Promise<string> {
  return QRCode.toDataURL(otpauthUri, { width: 220, margin: 2 });
}

export function computeHotp(secret: string, counter: number): string {
  const key = base32Decode(secret);
  const msg = Buffer.alloc(8);
  let tmp = counter;
  for (let i = 7; i >= 0; i--) {
    msg[i] = tmp & 0xff;
    tmp = Math.floor(tmp / 256);
  }
  const hmac = crypto.createHmac("sha1", key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, "0");
}

export function verifyTotpToken(
  secret: string,
  token: string,
  window = 1,
  nowMs = Date.now()
): boolean {
  const clean = String(token || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return false;

  const step = Math.floor(nowMs / 1000 / 30);
  const targetBuf = Buffer.from(clean, "utf8");
  for (let delta = -window; delta <= window; delta++) {
    const candidate = computeHotp(secret, step + delta);
    const candBuf = Buffer.from(candidate, "utf8");
    if (
      candBuf.length === targetBuf.length &&
      crypto.timingSafeEqual(candBuf, targetBuf)
    ) {
      return true;
    }
  }
  return false;
}

export function normalizeBackupCode(code: string): string {
  return String(code || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

export function hashBackupCode(code: string): string {
  return crypto
    .createHash("sha256")
    .update(normalizeBackupCode(code), "utf8")
    .digest("hex");
}

export function generateBackupCodes(count = 10): {
  plaintextCodes: string[];
  hashes: string[];
} {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const plaintextCodes: string[] = [];
  const hashes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(8);
    let raw = "";
    for (let j = 0; j < 8; j++) {
      raw += chars[bytes[j] % chars.length];
    }
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    plaintextCodes.push(formatted);
    hashes.push(hashBackupCode(formatted));
  }
  return { plaintextCodes, hashes };
}

export function getSuperAdmin2faStatus(
  userCreatedAtIso: string,
  totpEnabled: boolean,
  nowMs = Date.now()
): {
  totpEnabled: boolean;
  requiresSetupImmediately: boolean;
  inGracePeriod: boolean;
  graceEndsAt: string | null;
} {
  if (totpEnabled) {
    return {
      totpEnabled: true,
      requiresSetupImmediately: false,
      inGracePeriod: false,
      graceEndsAt: null,
    };
  }
  const deployIso = process.env.U6_2FA_DEPLOYED_AT || DEFAULT_U6_DEPLOYED_AT;
  const deployMs = new Date(deployIso).getTime();
  const createdMs = new Date(userCreatedAtIso).getTime();
  if (!Number.isFinite(createdMs) || createdMs >= deployMs) {
    // New Super Admin created at/after U6 deploy -> must set up immediately
    return {
      totpEnabled: false,
      requiresSetupImmediately: true,
      inGracePeriod: false,
      graceEndsAt: null,
    };
  }

  const graceEndsMs = deployMs + GRACE_DAYS * 86400 * 1000;
  const inGrace = nowMs <= graceEndsMs;
  return {
    totpEnabled: false,
    requiresSetupImmediately: !inGrace,
    inGracePeriod: inGrace,
    graceEndsAt: new Date(graceEndsMs).toISOString(),
  };
}
