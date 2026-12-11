import "server-only";

import { NextResponse } from "next/server";

import { rateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";

/** Auth + committee check + per-user rate limit for AI endpoints. */
export async function requireStaffForAi(bucket: string) {
  const s = await getSession();
  if (!s) return { error: NextResponse.json({ error: "נדרשת התחברות" }, { status: 401 }) };
  // Onboarding a brand-new building happens before membership exists only for
  // residents parsing; the caller must be staff of at least one building.
  const staff = s.memberships.some((m) => m.role === "admin" || m.role === "treasurer");
  if (!staff) return { error: NextResponse.json({ error: "רק חברי ועד" }, { status: 403 }) };
  if (!rateLimit(`${bucket}:${s.userId}`, 20, 60 * 60 * 1000)) {
    return { error: NextResponse.json({ error: "חרגתם ממכסת השימוש ב-AI. נסו שוב בעוד שעה." }, { status: 429 }) };
  }
  return { session: s };
}
