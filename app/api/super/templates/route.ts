import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminContext } from "@/lib/auth/context";
import {
  createSystemInvitationTemplate,
  listSystemInvitationTemplates,
  updateSystemInvitationTemplate,
} from "@/lib/super/templates";
import { getClientIp } from "@/lib/security/rate-limit";
import { superErrorResponse } from "@/lib/super/http";

export async function GET(request: NextRequest) {
  try {
    await getSuperAdminContext(request);
    const templates = await listSystemInvitationTemplates();
    return NextResponse.json({ templates });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tải danh sách mẫu thiệp hệ thống");
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    const template = await createSystemInvitationTemplate(
      ctx.userId,
      body,
      getClientIp(request)
    );
    return NextResponse.json({ template }, { status: 201 });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi tạo mẫu thiệp hệ thống");
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await getSuperAdminContext(request);
    const body = await request.json();
    const template = await updateSystemInvitationTemplate(
      ctx.userId,
      body.id,
      {
        name: body.name,
        layout: body.layout,
        isActive: body.isActive,
        sortOrder: body.sortOrder,
      },
      getClientIp(request)
    );
    return NextResponse.json({ template });
  } catch (error: any) {
    return superErrorResponse(error, "Lỗi cập nhật mẫu thiệp hệ thống");
  }
}
