import crypto from "crypto";

function getKey(): Buffer {
  const envKey = process.env.APP_ENCRYPTION_KEY || "default_test_encryption_key_32_bytes_long!!";
  try {
    const buf = Buffer.from(envKey, "base64");
    if (buf.length === 32) return buf;
  } catch {
    // ignore
  }
  // Hash to ensure exact 32 bytes
  return crypto.createHash("sha256").update(envKey).digest();
}

/**
 * Encrypts sensitive string credentials (SMTP pass, API keys, Webhook secrets) using AES-256-GCM.
 */
export function encryptSecret(plaintext: string): string {
  if (!plaintext) return "";
  const key = getKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  
  let encrypted = cipher.update(plaintext, "utf8", "base64");
  encrypted += cipher.final("base64");
  const authTag = cipher.getAuthTag();

  return `${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted}`;
}

/**
 * Decrypts sensitive credentials previously encrypted with encryptSecret.
 */
export function decryptSecret(encryptedPayload: string): string {
  if (!encryptedPayload) return "";
  const parts = encryptedPayload.split(":");
  if (parts.length !== 3) {
    // Might be unencrypted legacy / test string
    return encryptedPayload;
  }

  try {
    const key = getKey();
    const iv = Buffer.from(parts[0], "base64");
    const authTag = Buffer.from(parts[1], "base64");
    const ciphertext = parts[2];

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(ciphertext, "base64", "utf8");
    decrypted += decipher.final("utf8");
    return decrypted;
  } catch {
    // If decryption fails, return as-is
    return encryptedPayload;
  }
}

export const encryptString = encryptSecret;
export const decryptString = decryptSecret;

