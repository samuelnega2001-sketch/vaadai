import { NextResponse } from "next/server";

import { DEMO_COOKIE } from "@/lib/demo";

export function GET() {
  const res = new NextResponse(null, { status: 307, headers: { Location: "/login" } });
  res.cookies.delete(DEMO_COOKIE);
  return res;
}
