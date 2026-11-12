import { NextRequest } from "next/server";
import { GET as publicGet } from "@/app/api/public/events/[slug]/check-invite/route";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  return publicGet(request, context);
}
