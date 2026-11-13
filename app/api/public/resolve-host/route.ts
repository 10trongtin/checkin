import { NextRequest, NextResponse } from "next/server";
import { resolveHostTarget } from "@/lib/saas/host";

export async function GET(request: NextRequest) {
  const hostParam =
    request.nextUrl.searchParams.get("host") ||
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    "";

  const resolved = await resolveHostTarget(hostParam);
  return NextResponse.json(resolved, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
