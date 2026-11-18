import { eq, asc } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { renderInvitationCard, InvitationTemplateKey } from "./render";
import {
  uploadInvitationCard,
  extractAvatarStoragePath,
  downloadAvatarImage,
} from "@/lib/storage";
import { getEffectiveEventDomainInfo } from "@/lib/saas/domains";
import { resolvePoweredByBranding, formatPoweredByLabel } from "@/lib/billing/branding";
import {
  EventInvitationConfig,
  InvitationTemplateLayout,
  SYSTEM_INVITATION_TEMPLATES,
} from "@/lib/templates";

const VALID_TEMPLATE_KEYS: ReadonlySet<string> = new Set([
  ...SYSTEM_INVITATION_TEMPLATES.map((t) => t.key),
  "custom-image",
]);

function normalizeTemplateKey(key?: string | null): InvitationTemplateKey {
  if (key && VALID_TEMPLATE_KEYS.has(key)) {
    return key as InvitationTemplateKey;
  }
  return "navy-sang-trong";
}

export async function resolveImageAsDataUrl(rawUrl?: string | null): Promise<string | null> {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("data:")) return trimmed;

  const storagePath = extractAvatarStoragePath(trimmed);
  if (!storagePath) return null;

  try {
    const downloaded = await downloadAvatarImage(storagePath);
    if (!downloaded) return null;
    return `data:${downloaded.mimeType};base64,${downloaded.buffer.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function resolveEventTemplateSelection(invitationConfig?: any): Promise<{
  templateKey: InvitationTemplateKey;
  templateLayout: Partial<InvitationTemplateLayout> | null;
}> {
  const cfg = (invitationConfig as EventInvitationConfig) || {};

  if (cfg.templateMode === "CUSTOM_IMAGE") {
    return { templateKey: "custom-image", templateLayout: null };
  }

  if (cfg.templateId) {
    const [tmpl] = await db
      .select({
        key: schema.invitationTemplates.key,
        layout: schema.invitationTemplates.layout,
      })
      .from(schema.invitationTemplates)
      .where(eq(schema.invitationTemplates.id, String(cfg.templateId)))
      .limit(1);
    if (tmpl?.key) {
      return {
        templateKey: normalizeTemplateKey(tmpl.key),
        templateLayout:
          tmpl.layout && typeof tmpl.layout === "object"
            ? (tmpl.layout as Partial<InvitationTemplateLayout>)
            : null,
      };
    }
  }

  if (cfg.templateKey) {
    const normalized = normalizeTemplateKey(cfg.templateKey);
    const [tmpl] = await db
      .select({ layout: schema.invitationTemplates.layout })
      .from(schema.invitationTemplates)
      .where(eq(schema.invitationTemplates.key, cfg.templateKey))
      .limit(1);
    return {
      templateKey: normalized,
      templateLayout:
        tmpl?.layout && typeof tmpl.layout === "object"
          ? (tmpl.layout as Partial<InvitationTemplateLayout>)
          : null,
    };
  }

  const [defaultTmpl] = await db
    .select({
      key: schema.invitationTemplates.key,
      layout: schema.invitationTemplates.layout,
    })
    .from(schema.invitationTemplates)
    .where(eq(schema.invitationTemplates.isActive, true))
    .orderBy(asc(schema.invitationTemplates.sortOrder))
    .limit(1);

  return {
    templateKey: normalizeTemplateKey(defaultTmpl?.key),
    templateLayout:
      defaultTmpl?.layout && typeof defaultTmpl.layout === "object"
        ? (defaultTmpl.layout as Partial<InvitationTemplateLayout>)
        : null,
  };
}

/**
 * Resolves the active templateKey for an event from events.invitationConfig
 * falling back to the first active system template by sortOrder (§19.2).
 */
export async function resolveEventTemplateKey(
  invitationConfig?: any
): Promise<InvitationTemplateKey> {
  const { templateKey } = await resolveEventTemplateSelection(invitationConfig);
  return templateKey;
}

/**
 * Extracts explicit brand overrides (event.brandOverride -> tenant.brandConfig)
 * plus optional explicit accent/text customizations without clobbering a template's
 * own palette when no custom brand colors were configured (§19.2, §19.3).
 */
export async function resolveCardBrandOverride(
  event: { tenantId: string; brandOverride?: any; invitationConfig?: any },
  preloadedTenantBrand?: any
): Promise<{
  logoUrl?: string;
  primaryColor?: string;
  secondaryColor?: string;
} | undefined> {
  let tenantBrand = preloadedTenantBrand;
  if (tenantBrand === undefined) {
    const [tenantRow] = await db
      .select({ brandConfig: schema.tenants.brandConfig })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, event.tenantId))
      .limit(1);
    tenantBrand = tenantRow?.brandConfig || null;
  }

  const tb = (tenantBrand && typeof tenantBrand === "object" ? tenantBrand : {}) as Record<string, any>;
  const eb = (event.brandOverride && typeof event.brandOverride === "object"
    ? event.brandOverride
    : {}) as Record<string, any>;
  const inv = (event.invitationConfig && typeof event.invitationConfig === "object"
    ? event.invitationConfig
    : {}) as Record<string, any>;

  const merged: { logoUrl?: string; primaryColor?: string; secondaryColor?: string } = {};
  const logoUrl = eb.logoUrl || tb.logoUrl;
  const primaryColor = eb.primaryColor || tb.primaryColor;
  const secondaryColor = eb.secondaryColor || tb.secondaryColor || inv.accentColor;

  if (logoUrl) merged.logoUrl = String(logoUrl);
  if (primaryColor) merged.primaryColor = String(primaryColor);
  if (secondaryColor) merged.secondaryColor = String(secondaryColor);

  return Object.keys(merged).length > 0 ? merged : undefined;
}

export interface RenderRegistrationCardInput {
  registration: {
    id: string;
    tenantId: string;
    eventId: string;
    agencyId: string;
    attendeeTypeId: string;
    timeSlotId: string | null;
    fullName: string;
    avatarUrl: string | null;
    ticketCode: string | null;
    ticketSignature: string | null;
  };
  event: {
    id: string;
    tenantId: string;
    name: string;
    slug: string;
    startsAt: string | Date;
    location: string;
    brandOverride?: any;
    invitationConfig?: any;
  };
  agencyName?: string;
  attendeeTypeName?: string;
  timeSlotLabel?: string;
  effectiveBaseUrl?: string;
  tenantBrandConfig?: any;
  upload?: boolean;
}

/**
 * Single source of truth for rendering (and optionally uploading) a registration's PNG card (§8.2, §19.2, §19.3).
 * Used across worker, email service, dynamic image route, ticket reissue, and template change re-render.
 */
export async function renderRegistrationInvitationCard(
  input: RenderRegistrationCardInput
): Promise<{
  buffer: Buffer;
  templateKey: InvitationTemplateKey;
  imageUrl?: string;
}> {
  const { registration: reg, event } = input;
  if (!reg.ticketCode || !reg.ticketSignature) {
    throw new Error(`Registration ${reg.id} is missing ticketCode or ticketSignature`);
  }

  let agencyName = input.agencyName;
  if (!agencyName && reg.agencyId) {
    const [ag] = await db
      .select({ name: schema.agencies.name })
      .from(schema.agencies)
      .where(eq(schema.agencies.id, reg.agencyId))
      .limit(1);
    agencyName = ag?.name || "Khách mời";
  }

  let attendeeTypeName = input.attendeeTypeName;
  if (!attendeeTypeName && reg.attendeeTypeId) {
    const [at] = await db
      .select({ name: schema.attendeeTypes.name })
      .from(schema.attendeeTypes)
      .where(eq(schema.attendeeTypes.id, reg.attendeeTypeId))
      .limit(1);
    attendeeTypeName = at?.name || "Khách";
  }

  let timeSlotLabel = input.timeSlotLabel;
  if (timeSlotLabel === undefined && reg.timeSlotId) {
    const [slot] = await db
      .select({ label: schema.eventTimeSlots.label })
      .from(schema.eventTimeSlots)
      .where(eq(schema.eventTimeSlots.id, reg.timeSlotId))
      .limit(1);
    timeSlotLabel = slot?.label;
  }

  const effectiveBaseUrl =
    input.effectiveBaseUrl ||
    (await getEffectiveEventDomainInfo(event.id, event.slug)).baseUrl;

  const invCfg = (event.invitationConfig && typeof event.invitationConfig === "object"
    ? event.invitationConfig
    : {}) as EventInvitationConfig;

  const [templateSel, brandOverride, resolvedAvatarDataUrl, resolvedCustomBgDataUrl, poweredBy] =
    await Promise.all([
      resolveEventTemplateSelection(invCfg),
      resolveCardBrandOverride(event, input.tenantBrandConfig),
      resolveImageAsDataUrl(reg.avatarUrl),
      invCfg.templateMode === "CUSTOM_IMAGE" && invCfg.customBackgroundUrl
        ? resolveImageAsDataUrl(invCfg.customBackgroundUrl)
        : Promise.resolve(null),
      resolvePoweredByBranding(event.tenantId, event.id),
    ]);

  const buffer = await renderInvitationCard({
    ticketCode: reg.ticketCode,
    signature: reg.ticketSignature,
    eventName: event.name,
    startsAt: event.startsAt,
    location: event.location,
    fullName: reg.fullName,
    agencyName: agencyName || "Khách mời",
    attendeeTypeName: attendeeTypeName || "Khách",
    timeSlotLabel,
    avatarUrl: resolvedAvatarDataUrl || undefined,
    templateKey: templateSel.templateKey,
    templateLayout: templateSel.templateLayout,
    templateMode: invCfg.templateMode === "CUSTOM_IMAGE" ? "CUSTOM_IMAGE" : "SYSTEM",
    customBackgroundUrl: resolvedCustomBgDataUrl,
    customLayout: invCfg.customLayout || undefined,
    brandOverride,
    domain: effectiveBaseUrl,
    poweredByText: poweredBy.visible ? formatPoweredByLabel(poweredBy.text) : null,
  });

  let imageUrl: string | undefined;
  if (input.upload) {
    imageUrl = await uploadInvitationCard(buffer, {
      tenantId: reg.tenantId,
      eventId: event.id,
      ticketCode: reg.ticketCode,
    });
  }

  return { buffer, templateKey: templateSel.templateKey, imageUrl };
}
