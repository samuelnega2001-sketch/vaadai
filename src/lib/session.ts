import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import type { Apartment, Building, Profile } from "@/lib/database.types";
import { DEMO_COOKIE, demoAllowed, demoSession } from "@/lib/demo";
import { createClient } from "@/lib/supabase/server";

export const BUILDING_COOKIE = "vaad_building";

export type Membership = Apartment & { building: Building };

/** Per-request auth + tenancy context. RLS remains the real enforcement layer. */
export const getSession = cache(async () => {
  if (demoAllowed() && (await cookies()).get(DEMO_COOKIE)?.value === "1") {
    return demoSession() as unknown as RealSession;
  }
  return realSession();
});

type RealSession = Awaited<ReturnType<typeof realSession>>;

async function realSession() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return null;

  const [{ data: profile }, { data: apartments }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
    supabase
      .from("apartments")
      .select("*, building:buildings(*)")
      .eq("resident_id", userId)
      .order("created_at"),
  ]);

  const memberships = ((apartments ?? []) as unknown as Membership[]).filter((m) => m.building);
  const selected = (await cookies()).get(BUILDING_COOKIE)?.value;
  const current = memberships.find((m) => m.building_id === selected) ?? memberships[0] ?? null;

  return {
    supabase,
    userId,
    email: (claims?.claims?.email as string | undefined) ?? null,
    profile: (profile ?? null) as Profile | null,
    memberships,
    current,
    isStaff: current ? current.role === "admin" || current.role === "treasurer" : false,
    demo: false,
  };
}

/** For app pages: requires sign-in and a building membership. */
export async function requireMembership() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!s.current) redirect("/onboarding");
  return { ...s, current: s.current };
}
