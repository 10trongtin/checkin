import { NextRequest } from "next/server";
import { POST as publicPost } from "@/app/api/public/uploads/avatar/route";

export async function POST(request: NextRequest) {
  return publicPost(request);
}
