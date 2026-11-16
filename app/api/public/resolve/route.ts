import { NextRequest, NextResponse } from "next/server";
import { resolveHostTarget, getPrimaryAdminBaseUrl } from "@/lib/saas/host";
import { getEffectiveEventDomainInfo } from "@/lib/saas/domains";

/**
 * API #20: GET /api/public/resolve (§9.3, §17.5, §17.6)
 * Resolves Host header server-side (never trusts client-sent tenantId).
 * Returns 404 DOMAIN_NOT_FOUND when host does not match any active domain or admin host.
 */
export async function GET(request: NextRequest) {
  const hostHeader =
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    "";

  const resolved = await resolveHostTarget(hostHeader);

  if (resolved.kind === "UNKNOWN_HOST" || resolved.kind === "DOMAIN_CONFIGURING") {
    return NextResponse.json(
      {
        error: {
          code: "DOMAIN_NOT_FOUND",
          message: "Tên miền chưa được cấu hình trên hệ thống.",
        },
      },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (resolved.kind === "ADMIN_HOST") {
    return NextResponse.json(
      {
        tenantId: null,
        eventId: null,
        eventSlug: null,
        domainType: resolved.saasEnabled ? "ADMIN" : "PRIMARY",
        effectiveBaseUrl: getPrimaryAdminBaseUrl(),
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!resolved.eventId || !resolved.eventSlug || !resolved.tenantId) {
    return NextResponse.json(
      {
        error: {
          code: "DOMAIN_NOT_FOUND",
          message: "Tên miền chưa được cấu hình trên hệ thống.",
        },
      },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  const effective = await getEffectiveEventDomainInfo(
    resolved.eventId,
    resolved.eventSlug
  );

  const domainType =
    resolved.kind === "EVENT_CUSTOM_DOMAIN"
      ? resolved.isPrimaryCustomDomain
        ? "PRIMARY"
        : "CUSTOM"
      : resolved.kind === "INFEASIBLE_EVENT_SUBDOMAIN"
      ? "PRIMARY"
      : "SUBDOMAIN";

  return NextResponse.json(
    {
      tenantId: resolved.tenantId,
      eventId: resolved.eventId,
      eventSlug: resolved.eventSlug,
      domainType,
      effectiveBaseUrl: effective.baseUrl,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
