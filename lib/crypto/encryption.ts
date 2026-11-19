import crypto from "crypto";

const CURRENT_KEY_VERSION = "v1";

function deriveKeyMaterial(rawSecret: string): Buffer {
  try {
    const buf = Buffer.from(rawSecret, "base64");
    if (buf.length === 32) return buf;
  } catch {
    // Fall through to deterministic SHA-256 derivation for non-base64 strings
  }
  return crypto.createHash("sha256").update(rawSecret, "utf8").digest();
}

function getActiveEncryptionKey(): Buffer {
  const envKey = process.env.APP_ENCRYPTION_KEY?.trim();
  if (!envKey) {
    if (process.env.NODE_ENV === "test") {
      return deriveKeyMaterial("default_test_encryption_key_32_bytes_long!!");
    }
    throw new Error("Thiếu APP_ENCRYPTION_KEY để mã hoá và xác thực bí mật");
  }
  return deriveKeyMaterial(envKey);
}

function getPreviousKeyByVersion(version: string): Buffer | null {
  const rawPrev = process.env.APP_ENCRYPTION_KEYS_PREVIOUS?.trim();
  if (!rawPrev) return null;
  try {
    if (rawPrev.startsWith("{")) {
      const parsed = JSON.parse(rawPrev) as Record<string, string>;
      if (typeof parsed[version] === "string" && parsed[version].trim()) {
        return deriveKeyMaterial(parsed[version].trim());
      }
      return null;
    }
    for (const pair of rawPrev.split(",")) {
      const idx = pair.indexOf(":");
      if (idx > 0) {
        const v = pair.slice(0, idx).trim();
        const k = pair.slice(idx + 1).trim();
        if (v === version && k) return deriveKeyMaterial(k);
      }
    }
  } catch {
    return null;
  }
  return null;
}

function decryptWithKey(ivB64: string, tagB64: string, ctB64: string, key: Buffer): string {
  const iv = Buffer.from(ivB64, "base64");
  const authTag = Buffer.from(tagB64, "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  let decrypted = decipher.update(ctB64, "base64", "utf8");
  decrypted += decipher.final("utf8");
  return decrypted;
}

/**
 * Encrypts sensitive string credentials (SMTP pass, API keys, Webhook secrets)
 * using authenticated AES-256-GCM with per-record random nonce and key version (C.5).
 */
export function encryptSecret(plaintext: string): string {
  if (!plaintext) return "";
  const key = getActiveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);

  let encrypted = cipher.update(plaintext, "utf8", "base64");
  encrypted += cipher.final("base64");
  const authTag = cipher.getAuthTag();

  return `${CURRENT_KEY_VERSION}:${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted}`;
}

/**
 * Decrypts versioned (v1:iv:tag:ct) or legacy (iv:tag:ct) authenticated secrets (C.5).
 * Throws on tampered versioned payloads instead of leaking corrupt ciphertext.
 */
export function decryptSecret(encryptedPayload: string): string {
  if (!encryptedPayload) return "";
  const parts = encryptedPayload.split(":");

  if (parts.length === 4 && /^v\d+$/.test(parts[0])) {
    const [version, ivB64, tagB64, ctB64] = parts;
    const activeKey = getActiveEncryptionKey();
    try {
      return decryptWithKey(ivB64, tagB64, ctB64, activeKey);
    } catch (primaryErr) {
      const prevKey = getPreviousKeyByVersion(version);
      if (prevKey) {
        return decryptWithKey(ivB64, tagB64, ctB64, prevKey);
      }
      throw new Error("Không giải mã được bí mật đã lưu (sai khoá hoặc dữ liệu bị thay đổi)");
    }
  }

  if (parts.length !== 3) {
    // Plaintext legacy/test literal
    return encryptedPayload;
  }

  try {
    const key = getActiveEncryptionKey();
    return decryptWithKey(parts[0], parts[1], parts[2], key);
  } catch {
    return encryptedPayload;
  }
}

export const encryptString = encryptSecret;
export const decryptString = decryptSecret;
