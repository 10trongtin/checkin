/**
 * Server-side GA4 Measurement Protocol tracking (§5.5).
 * No-op when NEXT_PUBLIC_GA4_MEASUREMENT_ID or GA4_API_SECRET is missing.
 * Wrapped in try/catch, fire-and-forget, and strips all PII fields.
 */

export type BillingConversionEventName =
  | "trial_signup"
  | "trial_verified"
  | "event_created"
  | "first_checkin"
  | "payment_success";

const PII_KEYS = new Set([
  "email",
  "phone",
  "fullname",
  "full_name",
  "contactname",
  "contact_name",
  "companyname",
  "company_name",
  "name",
  "ip",
]);

export function sanitizeGa4Params(
  raw?: Record<string, string | number | null | undefined>
): Record<string, string | number> {
  const safe: Record<string, string | number> = {};
  if (!raw) return safe;

  for (const [k, v] of Object.entries(raw)) {
    if (v === undefined || v === null || v === "") continue;
    if (PII_KEYS.has(k.trim().toLowerCase())) continue;
    if (typeof v === "number") {
      if (Number.isFinite(v)) safe[k] = v;
    } else {
      safe[k] = String(v).slice(0, 100);
    }
  }
  return safe;
}

export interface TrackServerEventInput {
  name: BillingConversionEventName;
  clientId: string;
  params?: Record<string, string | number | null | undefined>;
}

let trackingFetchOverride: typeof fetch | null = null;

export function setTrackingFetchForTests(fn: typeof fetch | null): void {
  trackingFetchOverride = fn;
}

export async function trackServerEvent(
  input: TrackServerEventInput
): Promise<{ sent: boolean }> {
  const measurementId = process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID?.trim() || "";
  const apiSecret = process.env.GA4_API_SECRET?.trim() || "";

  if (!measurementId || !apiSecret) {
    return { sent: false };
  }

  // Avoid real network calls during unit tests unless explicitly overridden
  if (process.env.NODE_ENV === "test" && !trackingFetchOverride) {
    return { sent: false };
  }

  const fetchImpl = trackingFetchOverride || fetch;

  try {
    const endpoint = `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(
      measurementId
    )}&api_secret=${encodeURIComponent(apiSecret)}`;

    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: input.clientId,
        events: [
          {
            name: input.name,
            params: sanitizeGa4Params(input.params),
          },
        ],
      }),
      signal: AbortSignal.timeout(3000),
    });

    return { sent: Boolean(res?.ok) };
  } catch {
    return { sent: false };
  }
}
