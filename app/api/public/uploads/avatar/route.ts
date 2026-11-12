import { NextRequest, NextResponse } from "next/server";
import { uploadAvatarImage, validateImageBuffer } from "@/lib/storage";

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = (formData.get("file") || formData.get("avatar")) as File | null;

    if (!file) {
      return NextResponse.json(
        {
          error: {
            code: "FILE_REQUIRED",
            message: "Vui lòng chọn file ảnh để tải lên",
          },
        },
        { status: 422 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const validation = validateImageBuffer(buffer);
    if (!validation.valid) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_IMAGE",
            message: validation.error || "File ảnh không hợp lệ",
          },
        },
        { status: 422 }
      );
    }

    const avatarUrl = await uploadAvatarImage(buffer);

    return NextResponse.json(
      { avatarUrl },
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "X-Content-Type-Options": "nosniff",
        },
      }
    );
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: "UPLOAD_FAILED",
          message: error.message || "Tải ảnh lên thất bại",
        },
      },
      { status: 500 }
    );
  }
}
