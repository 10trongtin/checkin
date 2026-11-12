import { NextRequest } from "next/server";
import { POST as publicPost } from "@/app/api/public/events/[slug]/register/route";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  return publicPost(request, context);
}
