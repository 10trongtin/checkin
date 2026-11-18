import { NextResponse } from "next/server";

export function superErrorResponse(error: any, fallbackMessage = "Lỗi hệ thống") {
  const status = error?.statusCode || 500;
  return NextResponse.json(
    {
      error: {
        code: error?.code || "INTERNAL_SERVER_ERROR",
        message: status === 404 && error?.code === "NOT_FOUND" ? "Not Found" : error?.message || fallbackMessage,
        ...(error?.extra && typeof error.extra === "object" ? error.extra : {}),
      },
    },
    { status }
  );
}
