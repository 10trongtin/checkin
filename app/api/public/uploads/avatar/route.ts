import { NextRequest, NextResponse } from "next/server";
import { downloadAvatarImage, uploadAvatarImage, validateImageBuffer } from "@/lib/storage";

const SAFE_AVATAR_PATH_RE = /^[a-zA-Z0-9_-]+\/[a-f0-9-]+\.(jpg|png|webp)$/;

export async function GET(request: NextRequest) {
  try {
    const rawPath = request.nextUrl.searchParams.get("path")?.trim() || "";
    if (!rawPath || rawPath.includes("..") || !SAFE_AVATAR_PATH_RE.test(rawPath)) {
      return NextResponse.json(
        { error: { code: "INVALID_PATH", message: "Đường dẫn ảnh không hợp lệ" } },
        { status: 400 }
      );
    }

    const file = await downloadAvatarImage(rawPath);
    if (!file) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Không tìm thấy ảnh đại diện" } },
        { status: 404 }
      );
    }

    const ifNoneMatch = request.headers.get("if-none-match");
    if (ifNoneMatch && ifNoneMatch === file.etag) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: file.etag,
          "Cache-Control": "private, max-age=86400, immutable",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        "Content-Type": file.mimeType,
        ETag: file.etag,
        "Cache-Control": "private, max-age=86400, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: {
          code: "AVATAR_READ_FAILED",
          message: error.message || "Không thể tải ảnh đại diện",
        },
      },
      { status: 500 }
    );
  }
}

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
