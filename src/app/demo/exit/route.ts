import { NextResponse, type NextRequest } from "next/server";

import { DEMO_COOKIE } from "@/lib/demo";

export function GET(request: NextRequest) {
  const res = NextResponse.redirect(new URL("/login", request.url));
  res.cookies.delete(DEMO_COOKIE);
  return res;
}
