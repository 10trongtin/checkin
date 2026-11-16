import { NextRequest, NextResponse } from "next/server";
import { clearAuthCookies, SESSION_ID_COOKIE } from "@/lib/auth/supabase";
import { getSessionUser } from "@/lib/auth/context";
import { revokeSessionById } from "@/lib/auth/sessions";

export async function POST(request: NextRequest) {
  const sessionId = request.cookies.get(SESSION_ID_COOKIE)?.value;
  if (sessionId) {
    try {
      const ctx = await getSessionUser(request);
      await revokeSessionById(sessionId, ctx.userId, "USER_LOGOUT");
    } catch {
      // Session already expired/invalid or token missing; still clear client cookies
    }
  }

  const response = NextResponse.json({ success: true }, { status: 200 });
  clearAuthCookies(response);
  return response;
}
