import { NextResponse, type NextRequest } from "next/server";

import { DEMO_COOKIE, demoAllowed } from "@/lib/demo";

/** Development only: turn on demo mode (sample data, no sign-in) and open the dashboard. */
export function GET(request: NextRequest) {
  if (!demoAllowed()) return new NextResponse("Not found", { status: 404 });
  const res = NextResponse.redirect(new URL("/dashboard", request.url));
  res.cookies.set(DEMO_COOKIE, "1", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 8 });
  return res;
}
