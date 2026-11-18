import { createClient, SupabaseClient } from "@supabase/supabase-js";
import crypto from "crypto";

const MAX_AVATAR_SIZE = 5 * 1024 * 1024; // 5 MB (§6.3)
const AVATAR_PATH_RE = /^[a-zA-Z0-9_-]+\/[a-f0-9-]+\.(jpg|png|webp)$/;
const AVATAR_CACHE_MAX_ITEMS = 64;
const AVATAR_CACHE_MAX_BYTES = 512 * 1024;

interface CachedAvatarEntry {
  buffer: Buffer;
  mimeType: string;
  etag: string;
}

const globalForStorage = globalThis as unknown as {
  supabaseServerClient?: SupabaseClient | null;
  avatarMemoryCache?: Map<string, CachedAvatarEntry>;
};

function getAvatarCache(): Map<string, CachedAvatarEntry> {
  if (!globalForStorage.avatarMemoryCache) {
    globalForStorage.avatarMemoryCache = new Map();
  }
  return globalForStorage.avatarMemoryCache;
}

function setCachedAvatar(storagePath: string, buffer: Buffer, mimeType: string): string {
  const etag = `"${crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 24)}"`;
  if (buffer.length > AVATAR_CACHE_MAX_BYTES) return etag;

  const cache = getAvatarCache();
  if (cache.has(storagePath)) cache.delete(storagePath);
  cache.set(storagePath, { buffer, mimeType, etag });

  while (cache.size > AVATAR_CACHE_MAX_ITEMS) {
    const oldestKey = cache.keys().next().value;
    if (!oldestKey) break;
    cache.delete(oldestKey);
  }
  return etag;
}

function getCachedAvatar(storagePath: string): CachedAvatarEntry | null {
  const cache = getAvatarCache();
  const hit = cache.get(storagePath);
  if (!hit) return null;
  // Refresh LRU order
  cache.delete(storagePath);
  cache.set(storagePath, hit);
  return hit;
}

export function extractAvatarStoragePath(avatarUrl: string | null | undefined): string | null {
  if (!avatarUrl || !avatarUrl.startsWith("/api/public/uploads/avatar")) return null;
  try {
    const u = new URL(avatarUrl, "https://local.invalid");
    const rawPath = u.searchParams.get("path")?.trim() || "";
    if (!rawPath || rawPath.includes("..") || !AVATAR_PATH_RE.test(rawPath)) {
      return null;
    }
    return rawPath;
  } catch {
    return null;
  }
}

export interface ImageValidationResult {
  valid: boolean;
  mimeType: "image/jpeg" | "image/png" | "image/webp" | null;
  extension: "jpg" | "png" | "webp" | null;
  error?: string;
}

/**
 * Validates image buffer using magic bytes and size (§6.3).
 * Does not solely trust client-provided Content-Type or file extension.
 */
export function validateImageBuffer(buffer: Buffer): ImageValidationResult {
  if (!buffer || buffer.length === 0) {
    return {
      valid: false,
      mimeType: null,
      extension: null,
      error: "Tệp tải lên rỗng",
    };
  }

  if (buffer.length > MAX_AVATAR_SIZE) {
    return {
      valid: false,
      mimeType: null,
      extension: null,
      error: "Dung lượng ảnh vượt quá 5MB. Vui lòng chọn ảnh nhỏ hơn.",
    };
  }

  // Check JPEG (FF D8 FF)
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return {
      valid: true,
      mimeType: "image/jpeg",
      extension: "jpg",
    };
  }

  // Check PNG (89 50 4E 47 0D 0A 1A 0A)
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return {
      valid: true,
      mimeType: "image/png",
      extension: "png",
    };
  }

  // Check WebP (RIFF....WEBP)
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 && // R
    buffer[1] === 0x49 && // I
    buffer[2] === 0x46 && // F
    buffer[3] === 0x46 && // F
    buffer[8] === 0x57 && // W
    buffer[9] === 0x45 && // E
    buffer[10] === 0x42 && // B
    buffer[11] === 0x50 // P
  ) {
    return {
      valid: true,
      mimeType: "image/webp",
      extension: "webp",
    };
  }

  return {
    valid: false,
    mimeType: null,
    extension: null,
    error: "Định dạng file không được hỗ trợ. Vui lòng tải file ảnh JPG, PNG hoặc WebP.",
  };
}

/**
 * Returns singleton Supabase server client using service role key (SERVER ONLY §20).
 */
export function getSupabaseServerClient() {
  if (globalForStorage.supabaseServerClient !== undefined) {
    return globalForStorage.supabaseServerClient;
  }

  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    return null;
  }

  globalForStorage.supabaseServerClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return globalForStorage.supabaseServerClient;
}

/**
 * Uploads an avatar image to the private "avatars" bucket (§6.3, §13).
 */
export async function uploadAvatarImage(
  buffer: Buffer,
  options?: { tenantId?: string; eventId?: string }
): Promise<string> {
  const validation = validateImageBuffer(buffer);
  if (!validation.valid || !validation.extension) {
    throw new Error(validation.error || "File ảnh không hợp lệ");
  }

  const supabase = getSupabaseServerClient();
  const fileId = crypto.randomUUID();
  const tenantFolder = options?.tenantId || "default";
  const filePath = `${tenantFolder}/${fileId}.${validation.extension}`;

  if (supabase) {
    const { data, error } = await supabase.storage
      .from("avatars")
      .upload(filePath, buffer, {
        contentType: validation.mimeType || "application/octet-stream",
        upsert: false,
      });

    if (!error && data?.path) {
      if (validation.mimeType) {
        setCachedAvatar(data.path, buffer, validation.mimeType);
      }
      // Private bucket "avatars" is served via our proxy route or short-lived signed URL for LCD
      return `/api/public/uploads/avatar?path=${encodeURIComponent(data.path)}`;
    }
    console.error(
      "[storage] uploadAvatarImage: Supabase Storage upload failed, falling back to data URL:",
      error?.message || "Missing uploaded path"
    );
  } else {
    console.warn(
      "[storage] uploadAvatarImage: Supabase Storage client unavailable (check SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY), falling back to data URL"
    );
  }

  // Fallback for local development/testing without live storage connectivity
  const base64Data = buffer.toString("base64");
  return `data:${validation.mimeType};base64,${base64Data}`;
}

/**
 * Downloads an avatar image from the private "avatars" bucket (§6.3, §13),
 * backed by bounded in-memory LRU cache to eliminate repeat Storage hops.
 */
export async function downloadAvatarImage(storagePath: string): Promise<{
  buffer: Buffer;
  mimeType: string;
  etag: string;
} | null> {
  if (!storagePath) return null;

  const cached = getCachedAvatar(storagePath);
  if (cached) return cached;

  const supabase = getSupabaseServerClient();
  if (!supabase) return null;

  const { data, error } = await supabase.storage.from("avatars").download(storagePath);
  if (error || !data) return null;

  const arrayBuffer = await data.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const validation = validateImageBuffer(buffer);
  if (!validation.valid || !validation.mimeType) return null;

  const etag = setCachedAvatar(storagePath, buffer, validation.mimeType);
  return {
    buffer,
    mimeType: validation.mimeType,
    etag,
  };
}

/**
 * Generates a short-lived signed URL for direct browser loading on consented LCD displays.
 * Never call unless LCD_DISPLAY consent is verified true (§25.9).
 */
export async function getSignedAvatarUrl(
  avatarUrl: string | null | undefined,
  expiresInSeconds = 300
): Promise<string | null> {
  const storagePath = extractAvatarStoragePath(avatarUrl);
  if (!storagePath) return null;

  const supabase = getSupabaseServerClient();
  if (!supabase) return null;

  try {
    const { data, error } = await supabase.storage
      .from("avatars")
      .createSignedUrl(storagePath, expiresInSeconds);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}

/**
 * Uploads a rendered invitation card PNG to the "invitations" bucket (§8.2, §12.6, §17.3).
 * Storage path: tenants/<tenantId>/events/<eventId>/<ticketCode>.png
 */
export async function uploadInvitationCard(
  pngBuffer: Buffer,
  params: { tenantId: string; eventId: string; ticketCode: string }
): Promise<string> {
  const { tenantId, eventId, ticketCode } = params;
  const filePath = `tenants/${tenantId}/events/${eventId}/${ticketCode}.png`;
  const supabase = getSupabaseServerClient();

  if (supabase) {
    const { data, error } = await supabase.storage
      .from("invitations")
      .upload(filePath, pngBuffer, {
        contentType: "image/png",
        upsert: true,
      });

    if (!error && data?.path) {
      const { data: urlData } = supabase.storage
        .from("invitations")
        .getPublicUrl(data.path);
      return urlData.publicUrl;
    }
  }

  // Fallback to internal API image route
  return `/api/public/tickets/${ticketCode}/image`;
}

/**
 * Deletes a file from Supabase Storage bucket (§12.4).
 */
export async function deleteFileFromStorage(
  bucket: "avatars" | "invitations",
  filePath: string
): Promise<boolean> {
  const supabase = getSupabaseServerClient();
  if (!supabase || !filePath) return false;

  try {
    const { error } = await supabase.storage.from(bucket).remove([filePath]);
    return !error;
  } catch (err) {
    console.warn(`[STORAGE_DELETE_ERROR] Failed to delete ${filePath} from ${bucket}:`, err);
    return false;
  }
}

const MAX_REFUND_EVIDENCE_SIZE = 10 * 1024 * 1024; // 10 MB (§7.6)

export interface RefundEvidenceValidation {
  valid: boolean;
  mimeType: "image/jpeg" | "image/png" | "application/pdf" | null;
  extension: "jpg" | "png" | "pdf" | null;
  error?: string;
}

/**
 * Validates refund proof buffer by magic bytes & 10 MB limit (JPG, PNG, PDF — §7.6).
 */
export function validateRefundEvidenceBuffer(buffer: Buffer): RefundEvidenceValidation {
  if (!buffer || buffer.length === 0) {
    return { valid: false, mimeType: null, extension: null, error: "Tệp bằng chứng hoàn tiền rỗng." };
  }
  if (buffer.length > MAX_REFUND_EVIDENCE_SIZE) {
    return {
      valid: false,
      mimeType: null,
      extension: null,
      error: "Tệp bằng chứng vượt quá dung lượng tối đa 10 MB.",
    };
  }
  // JPEG: FF D8 FF
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { valid: true, mimeType: "image/jpeg", extension: "jpg" };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return { valid: true, mimeType: "image/png", extension: "png" };
  }
  // PDF: %PDF-
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return { valid: true, mimeType: "application/pdf", extension: "pdf" };
  }
  return {
    valid: false,
    mimeType: null,
    extension: null,
    error: "Định dạng bằng chứng chỉ hỗ trợ JPG, PNG hoặc PDF.",
  };
}

/**
 * Uploads refund transfer proof into private bucket `refund-evidence` (§7.6).
 */
export async function uploadRefundEvidence(
  buffer: Buffer,
  params: { refundId: string; mimeType: "image/jpeg" | "image/png" | "application/pdf"; extension: "jpg" | "png" | "pdf" }
): Promise<string> {
  const filePath = `refunds/${params.refundId}/${crypto.randomUUID()}.${params.extension}`;
  const supabase = getSupabaseServerClient();

  if (supabase) {
    const { data, error } = await supabase.storage
      .from("refund-evidence")
      .upload(filePath, buffer, {
        contentType: params.mimeType,
        upsert: false,
      });

    if (error || !data?.path) {
      throw new Error("Không thể tải tệp bằng chứng hoàn tiền lên kho lưu trữ.");
    }
    return data.path;
  }

  // Fallback path reference in environments without Supabase Storage (unit tests)
  return `local://refund-evidence/${filePath}`;
}

export async function getSignedRefundEvidenceUrl(
  storagePath: string | null | undefined,
  expiresInSeconds = 300
): Promise<string | null> {
  if (!storagePath || storagePath.startsWith("local://")) return storagePath || null;
  const supabase = getSupabaseServerClient();
  if (!supabase) return null;

  try {
    const { data, error } = await supabase.storage
      .from("refund-evidence")
      .createSignedUrl(storagePath, expiresInSeconds);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}


