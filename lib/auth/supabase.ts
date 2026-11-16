import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export const ACCESS_TOKEN_COOKIE = "picity_sb_access_token";
export const REFRESH_TOKEN_COOKIE = "picity_sb_refresh_token";
export const SESSION_ID_COOKIE = "picity_session_id";

export function getSupabaseAuthClient() {
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error("Thiếu cấu hình SUPABASE_URL hoặc SUPABASE_ANON_KEY");
  }

  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Returns a server-only Supabase Admin client when SUPABASE_SERVICE_ROLE_KEY is configured.
 * Returns null gracefully when the key is missing (never throws or falls back to anon key).
 */
export function getSupabaseServiceClient() {
  const url = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    return null;
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export async function verifySupabaseAccessToken(
  accessToken: string
): Promise<{ authUserId: string; email: string; emailConfirmed: boolean } | null> {
  if (!accessToken || !process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) {
    return null;
  }

  try {
    const supabase = getSupabaseAuthClient();
    const { data, error } = await supabase.auth.getUser(accessToken);
    if (error || !data.user || !data.user.email) {
      return null;
    }
    const emailConfirmed = Boolean(data.user.email_confirmed_at);
    return {
      authUserId: data.user.id,
      email: data.user.email.toLowerCase(),
      emailConfirmed,
    };
  } catch {
    return null;
  }
}

export function setAuthCookies(
  response: NextResponse,
  accessToken: string,
  refreshToken: string,
  expiresInSeconds = 3600,
  sessionOptions?: { sessionId?: string; sessionMaxAgeSeconds?: number }
): void {
  const isProd = process.env.NODE_ENV === "production";
  const sessionMaxAge = sessionOptions?.sessionMaxAgeSeconds ?? 12 * 3600;

  response.cookies.set(ACCESS_TOKEN_COOKIE, accessToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
    maxAge: Math.max(expiresInSeconds, sessionMaxAge),
  });

  response.cookies.set(REFRESH_TOKEN_COOKIE, refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
    maxAge: sessionMaxAge,
  });

  if (sessionOptions?.sessionId) {
    response.cookies.set(SESSION_ID_COOKIE, sessionOptions.sessionId, {
      httpOnly: true,
      secure: isProd,
      sameSite: "lax",
      path: "/",
      maxAge: sessionMaxAge,
    });
  }
}

export function clearAuthCookies(response: NextResponse): void {
  response.cookies.delete(ACCESS_TOKEN_COOKIE);
  response.cookies.delete(REFRESH_TOKEN_COOKIE);
  response.cookies.delete(SESSION_ID_COOKIE);
}
