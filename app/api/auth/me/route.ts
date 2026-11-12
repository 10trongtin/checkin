import { NextRequest, NextResponse } from "next/server";
import { getAdminContext } from "@/lib/auth/context";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    return NextResponse.json({ user: ctx }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: error.code || "UNAUTHORIZED",
          message: error.message || "Chưa đăng nhập",
        },
      },
      { status: error.statusCode || 401 }
    );
  }
}
