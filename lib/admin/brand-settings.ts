import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { resolveBranding } from "@/lib/registration/service";
import { logAudit } from "@/lib/audit/log";
import type { ResolvedBranding } from "@/lib/registration/types";

export const ALLOWED_BRAND_FONTS = [
  { key: "be-vietnam-pro", label: "Be Vietnam Pro (Mặc định)" },
  { key: "inter", label: "Inter" },
  { key: "montserrat", label: "Montserrat" },
  { key: "playfair-display", label: "Playfair Display" },
] as const;

export type BrandFontKey = (typeof ALLOWED_BRAND_FONTS)[number]["key"];

export interface BrandConfigInput {
  logoUrl?: string | null;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  fontKey?: string | null;
}

export interface TenantBrandSettingsView {
  tenantId: string;
  tenantName: string;
  brandConfig: {
    logoUrl: string | null;
    primaryColor: string | null;
    secondaryColor: string | null;
    fontKey: string | null;
  };
  resolvedBranding: ResolvedBranding;
}

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

function createValidationError(code: string, message: string): Error {
  const err: any = new Error(message);
  err.statusCode = 422;
  err.code = code;
  return err;
}

export function normalizeBrandLogoUrl(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//") || trimmed.includes("..")) {
      throw createValidationError("INVALID_LOGO_URL", "Đường dẫn logo không hợp lệ");
    }
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw createValidationError(
        "INVALID_LOGO_URL",
        "Đường dẫn logo chỉ chấp nhận http(s):// hoặc đường dẫn nội bộ /..."
      );
    }
    return parsed.toString();
  } catch (err: any) {
    if (err?.code === "INVALID_LOGO_URL") throw err;
    throw createValidationError("INVALID_LOGO_URL", "Đường dẫn logo không hợp lệ");
  }
}

export function validateAndNormalizeBrandConfig(
  input: BrandConfigInput,
  currentConfig?: Record<string, any> | null
): {
  logoUrl: string | null;
  primaryColor: string | null;
  secondaryColor: string | null;
  fontKey: string | null;
} {
  const base = currentConfig && typeof currentConfig === "object" ? currentConfig : {};

  let logoUrl: string | null = base.logoUrl || null;
  if (input.logoUrl !== undefined) {
    logoUrl = normalizeBrandLogoUrl(input.logoUrl);
  }

  let primaryColor: string | null = base.primaryColor || null;
  if (input.primaryColor !== undefined) {
    const clean = input.primaryColor ? String(input.primaryColor).trim() : "";
    if (!clean) {
      primaryColor = null;
    } else if (!HEX_COLOR_RE.test(clean)) {
      throw createValidationError(
        "INVALID_COLOR",
        "Mã màu chính phải đúng định dạng Hex #RRGGBB (ví dụ #0A2969)"
      );
    } else {
      primaryColor = clean.toUpperCase();
    }
  }

  let secondaryColor: string | null = base.secondaryColor || null;
  if (input.secondaryColor !== undefined) {
    const clean = input.secondaryColor ? String(input.secondaryColor).trim() : "";
    if (!clean) {
      secondaryColor = null;
    } else if (!HEX_COLOR_RE.test(clean)) {
      throw createValidationError(
        "INVALID_COLOR",
        "Mã màu phụ phải đúng định dạng Hex #RRGGBB (ví dụ #00D2D3)"
      );
    } else {
      secondaryColor = clean.toUpperCase();
    }
  }

  let fontKey: string | null = base.fontKey || null;
  if (input.fontKey !== undefined) {
    const clean = input.fontKey ? String(input.fontKey).trim() : "";
    if (!clean) {
      fontKey = null;
    } else if (!ALLOWED_BRAND_FONTS.some((f) => f.key === clean)) {
      throw createValidationError("INVALID_FONT_KEY", "Font chữ được chọn không được hỗ trợ");
    } else {
      fontKey = clean;
    }
  }

  return {
    logoUrl,
    primaryColor,
    secondaryColor,
    fontKey,
  };
}

/**
 * Loads tenant-level branding settings and resolved branding (§19.3, API #23).
 */
export async function getTenantBrandSettings(
  tenantId: string
): Promise<TenantBrandSettingsView> {
  const [tenant] = await db
    .select({
      id: schema.tenants.id,
      name: schema.tenants.name,
      brandConfig: schema.tenants.brandConfig,
    })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);

  if (!tenant) {
    const err: any = new Error("Tổ chức không tồn tại");
    err.statusCode = 404;
    err.code = "TENANT_NOT_FOUND";
    throw err;
  }

  const raw =
    tenant.brandConfig && typeof tenant.brandConfig === "object"
      ? (tenant.brandConfig as Record<string, any>)
      : {};

  const brandConfig = {
    logoUrl: typeof raw.logoUrl === "string" && raw.logoUrl ? raw.logoUrl : null,
    primaryColor:
      typeof raw.primaryColor === "string" && raw.primaryColor ? raw.primaryColor : null,
    secondaryColor:
      typeof raw.secondaryColor === "string" && raw.secondaryColor ? raw.secondaryColor : null,
    fontKey: typeof raw.fontKey === "string" && raw.fontKey ? raw.fontKey : null,
  };

  return {
    tenantId: tenant.id,
    tenantName: tenant.name,
    brandConfig,
    resolvedBranding: resolveBranding(null, brandConfig),
  };
}

/**
 * Updates tenant-level branding settings (§19.3, API #23).
 */
export async function updateTenantBrandSettings(
  tenantId: string,
  actorUserId: string,
  input: BrandConfigInput
): Promise<TenantBrandSettingsView> {
  const [tenant] = await db
    .select({
      id: schema.tenants.id,
      name: schema.tenants.name,
      brandConfig: schema.tenants.brandConfig,
    })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId))
    .limit(1);

  if (!tenant) {
    const err: any = new Error("Tổ chức không tồn tại");
    err.statusCode = 404;
    err.code = "TENANT_NOT_FOUND";
    throw err;
  }

  const currentRaw =
    tenant.brandConfig && typeof tenant.brandConfig === "object"
      ? (tenant.brandConfig as Record<string, any>)
      : {};

  const nextBrandConfig = validateAndNormalizeBrandConfig(input, currentRaw);

  await db
    .update(schema.tenants)
    .set({
      brandConfig: nextBrandConfig,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(schema.tenants.id, tenantId));

  await logAudit({
    tenantId,
    actorUserId,
    action: "settings.brand.update",
    entityType: "tenant",
    entityId: tenantId,
    detail: {
      changedFields: Object.keys(input),
      brandConfig: nextBrandConfig,
    },
  });

  return {
    tenantId: tenant.id,
    tenantName: tenant.name,
    brandConfig: nextBrandConfig,
    resolvedBranding: resolveBranding(null, nextBrandConfig),
  };
}
