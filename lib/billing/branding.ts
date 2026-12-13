import { can, loadCanContext, type CanEventInput, type CanTenantInput } from "./can";
import { isBillingEnabled } from "./config";
import { getSystemSettings } from "@/lib/super/system-settings";

export interface PoweredByBrandingResult {
  visible: boolean;
  text: string;
  removalBenefitLabel: string;
}

/**
 * Formats the system-wide attribution line consistently across Card PNG, Ticket Page, LCD, and Wizard Preview (§5.6, P2-48).
 */
export function formatPoweredByLabel(poweredByText?: string | null): string {
  const clean = typeof poweredByText === "string" && poweredByText.trim()
    ? poweredByText.trim()
    : "Check-in bởi hệ thống";
  return clean;
}

/**
 * Pure synchronous check using the canonical `can()` engine (§5.6).
 */
export function resolvePoweredByBrandingSync(params: {
  tenant: CanTenantInput;
  event?: CanEventInput | null;
  poweredByText?: string | null;
  billingEnabled?: boolean;
  currentNow?: Date;
}): PoweredByBrandingResult {
  const text = formatPoweredByLabel(params.poweredByText);
  const decision = can(params.tenant, params.event || null, "remove_powered_by_branding", {
    billingEnabled: params.billingEnabled ?? isBillingEnabled(),
    currentNow: params.currentNow,
  });

  return {
    visible: !decision.allowed,
    text,
    removalBenefitLabel: `Gỡ dòng '${text}'`,
  };
}

/**
 * Resolves live powered-by branding status & configured system text for a tenant/event (§5.6, §7.2).
 * Always reflects latest Super Admin `systemBranding.poweredByText` without per-tenant toggle.
 */
export async function resolvePoweredByBranding(
  tenantId: string,
  eventId?: string | null
): Promise<PoweredByBrandingResult> {
  if (!isBillingEnabled()) {
    const sys = await getSystemSettings().catch(() => null);
    const text = formatPoweredByLabel(sys?.systemBranding?.poweredByText);
    return {
      visible: false,
      text,
      removalBenefitLabel: `Gỡ dòng '${text}'`,
    };
  }

  const ctx = await loadCanContext(tenantId, eventId);
  return resolvePoweredByBrandingSync({
    tenant: ctx.tenant,
    event: ctx.event,
    poweredByText: ctx.poweredByText,
    billingEnabled: true,
  });
}
