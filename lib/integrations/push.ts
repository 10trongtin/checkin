import crypto from "crypto";
import { eq, and } from "drizzle-orm";
import { db } from "@/lib/db";
import * as schema from "@/db/schema";
import { decryptSecret } from "@/lib/crypto/encryption";
import { isSystemDataPushEnabled } from "@/lib/super/system-settings";
import { getTenantPlanLimits } from "@/lib/saas/limits";
import { can, loadCanContext } from "@/lib/billing/can";

export interface DataPushPayload {
  eventKind: "REGISTRATION_CREATED" | "REGISTRATION_APPROVED" | "CHECKED_IN" | "TEST";
  timestamp: string;
  dedupeKey: string;
  eventId: string;
  eventName: string;
  registration?: {
    id: string;
    ticketCode: string | null;
    fullName: string;
    phone: string;
    email: string;
    agencyName?: string;
    attendeeTypeName?: string;
    timeSlotLabel?: string;
    plannedGuestCount: number;
    checkedInPartySize?: number | null;
    status: string;
    registrationSource: string;
    createdAt: string;
    approvedAt?: string | null;
    checkedInAt?: string | null;
  };
}

export function computeHmacSignature(payloadString: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payloadString, "utf8").digest("hex");
}

export async function dispatchDataPush(params: {
  eventId: string;
  tenantId: string;
  registrationId?: string | null;
  eventKind: "REGISTRATION_CREATED" | "REGISTRATION_APPROVED" | "CHECKED_IN" | "TEST";
  dedupeKey: string;
}): Promise<{
  success: boolean;
  deliveryId: string;
  error?: string;
  disabledBySuperAdmin?: boolean;
}> {
  const { eventId, tenantId, registrationId, eventKind, dedupeKey } = params;

  // 0. Check Super Admin master switch, tenant feature flag & billing gate (§3.5, §25.8, §10.8)
  const [systemDataPushEnabled, planInfo, canCtx] = await Promise.all([
    isSystemDataPushEnabled(),
    getTenantPlanLimits(tenantId),
    loadCanContext(tenantId, eventId),
  ]);
  const pushDecision = can(canCtx.tenant, canCtx.event, "use_data_push", {
    systemDataPushEnabled,
    configuredTierLimits: canCtx.configuredTierLimits,
    catalogLimits: canCtx.catalogLimits,
    activeGrants: canCtx.activeGrants,
    intent: "execute",
  });
  const dataPushEnabled =
    pushDecision.allowed && systemDataPushEnabled && planInfo.featureFlags.integrationsEnabled;
  if (!dataPushEnabled) {
    const disabledMsg =
      pushDecision.message || "Tính năng đẩy dữ liệu đang tắt hoặc gói hiện tại chưa bao gồm.";
    await db
      .update(schema.integrationDeliveries)
      .set({
        status: "FAILED",
        lastError: disabledMsg,
        updatedAt: new Date().toISOString(),
      })
      .where(
        and(
          eq(schema.integrationDeliveries.dedupeKey, dedupeKey),
          eq(schema.integrationDeliveries.status, "QUEUED")
        )
      );

    return {
      success: false,
      deliveryId: "",
      error: disabledMsg,
      disabledBySuperAdmin: !systemDataPushEnabled || !planInfo.featureFlags.integrationsEnabled,
    };
  }

  // 1. Check if integration is configured for this event (§25.8)
  const integrations = await db
    .select()
    .from(schema.eventIntegrations)
    .where(eq(schema.eventIntegrations.eventId, eventId))
    .limit(1);

  if (integrations.length === 0 || !integrations[0].enabled || !integrations[0].destinationUrl) {
    // Integration is not configured or disabled -> create delivery record marked as SKIPPED / DELIVERED
    return { success: true, deliveryId: "" };
  }

  const integration = integrations[0];
  const configuredEvents = (integration.events as string[]) || [];
  if (eventKind !== "TEST" && !configuredEvents.includes(eventKind)) {
    return { success: true, deliveryId: "" };
  }

  // 2. Load Event
  const eventList = await db
    .select()
    .from(schema.events)
    .where(eq(schema.events.id, eventId))
    .limit(1);
  const event = eventList[0];

  // 3. Load Registration if present
  let regDetails: DataPushPayload["registration"] | undefined;
  if (registrationId) {
    const regList = await db
      .select()
      .from(schema.registrations)
      .where(eq(schema.registrations.id, registrationId))
      .limit(1);

    if (regList[0]) {
      const reg = regList[0];
      const agency = (
        await db
          .select({ name: schema.agencies.name })
          .from(schema.agencies)
          .where(eq(schema.agencies.id, reg.agencyId))
          .limit(1)
      )[0];

      let attendeeTypeName = "Khách";
      if (reg.attendeeTypeId) {
        const at = (
          await db
            .select({ name: schema.attendeeTypes.name })
            .from(schema.attendeeTypes)
            .where(eq(schema.attendeeTypes.id, reg.attendeeTypeId))
            .limit(1)
        )[0];
        if (at) attendeeTypeName = at.name;
      }

      let timeSlotLabel: string | undefined;
      if (reg.timeSlotId) {
        const slot = (
          await db
            .select({ label: schema.eventTimeSlots.label })
            .from(schema.eventTimeSlots)
            .where(eq(schema.eventTimeSlots.id, reg.timeSlotId))
            .limit(1)
        )[0];
        if (slot) timeSlotLabel = slot.label;
      }

      regDetails = {
        id: reg.id,
        ticketCode: reg.ticketCode,
        fullName: reg.fullName,
        phone: reg.phone,
        email: reg.email,
        agencyName: agency?.name || "Khách mời",
        attendeeTypeName,
        timeSlotLabel,
        plannedGuestCount: reg.plannedGuestCount,
        checkedInPartySize: reg.status === "CHECKED_IN" ? reg.checkedInPartySize : null,
        status: reg.status,
        registrationSource: reg.registrationSource,
        createdAt: reg.createdAt,
        approvedAt: reg.approvedAt,
        checkedInAt: reg.checkedInAt,
      };
    }
  }

  const payload: DataPushPayload = {
    eventKind,
    timestamp: new Date().toISOString(),
    dedupeKey,
    eventId,
    eventName: event ? event.name : "Picity Event",
    registration: regDetails,
  };

  const payloadString = JSON.stringify(payload);
  const secret = integration.signingSecretEncrypted
    ? decryptSecret(integration.signingSecretEncrypted)
    : "default_signing_secret";
  const signature = computeHmacSignature(payloadString, secret);

  // 4. Create or find delivery record
  let delivery = (
    await db
      .select()
      .from(schema.integrationDeliveries)
      .where(eq(schema.integrationDeliveries.dedupeKey, dedupeKey))
      .limit(1)
  )[0];

  if (!delivery) {
    const createdDeliveries = await db
      .insert(schema.integrationDeliveries)
      .values({
        tenantId,
        eventId,
        integrationId: integration.id,
        registrationId: registrationId || null,
        eventKind,
        dedupeKey,
        status: "QUEUED",
        attempts: 1,
      })
      .returning();
    delivery = createdDeliveries[0];
  } else {
    await db
      .update(schema.integrationDeliveries)
      .set({
        attempts: delivery.attempts + 1,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(schema.integrationDeliveries.id, delivery.id));
  }

  // 5. HTTP POST Request with 5s timeout (§25.8)
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    const response = await fetch(integration.destinationUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Picity-Signature": `sha256=${signature}`,
        "X-Picity-Event": eventKind,
        "X-Picity-Delivery": dedupeKey,
      },
      body: payloadString,
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      const errorMsg = `HTTP ${response.status}: ${errorText.slice(0, 200)}`;

      await db
        .update(schema.integrationDeliveries)
        .set({
          status: "FAILED",
          lastError: errorMsg,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(schema.integrationDeliveries.id, delivery.id));

      return { success: false, deliveryId: delivery.id, error: errorMsg };
    }

    await db
      .update(schema.integrationDeliveries)
      .set({
        status: "SENT",
        lastError: null,
        sentAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(schema.integrationDeliveries.id, delivery.id));

    return { success: true, deliveryId: delivery.id };
  } catch (error: any) {
    const errorMsg = error.name === "AbortError" ? "Request timed out after 5000ms" : error.message || "Network error";

    await db
      .update(schema.integrationDeliveries)
      .set({
        status: "FAILED",
        lastError: errorMsg,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(schema.integrationDeliveries.id, delivery.id));

    return { success: false, deliveryId: delivery.id, error: errorMsg };
  }
}
