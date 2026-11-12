import { NextResponse } from "next/server";
import { clearAuthCookies } from "@/lib/auth/supabase";

export async function POST() {
  const response = NextResponse.json({ success: true }, { status: 200 });
  clearAuthCookies(response);
  return response;
}
