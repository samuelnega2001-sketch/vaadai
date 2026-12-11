"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { type ActionState, friendlyDbError } from "@/lib/action";
import { normalizePhone } from "@/lib/phone";
import { BUILDING_COOKIE, getSession } from "@/lib/session";

async function selectBuilding(id: string) {
  (await cookies()).set(BUILDING_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

const buildingSchema = z.object({
  name: z.string().trim().min(1, "שם הבניין חובה").max(120),
  address: z.string().trim().min(1, "כתובת חובה").max(200),
  city: z.string().trim().min(1, "עיר חובה").max(80),
  total_apartments: z.coerce.number().int().min(1, "מספר דירות לא תקין").max(2000),
  monthly_fee_default: z.coerce.number().min(0).max(100_000),
  apartment_number: z.string().trim().min(1, "מספר הדירה שלך חובה").max(20),
  accept_terms: z.literal("on", { error: "יש לאשר את תנאי השימוש" }),
});

export async function createBuilding(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) redirect("/login");
  const parsed = buildingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "נתונים לא תקינים" };
  const d = parsed.data;

  const { data: buildingId, error } = await s.supabase.rpc("create_building", {
    p_name: d.name,
    p_address: d.address,
    p_city: d.city,
    p_total_apartments: d.total_apartments,
    p_monthly_fee_default: d.monthly_fee_default,
    p_apartment_number: d.apartment_number,
    p_accept_terms: true,
  });
  if (error || !buildingId) return { error: friendlyDbError(error) };
  await selectBuilding(buildingId);
  redirect("/onboarding?step=residents");
}

export async function joinWithCode(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) redirect("/login");
  const code = z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s-]/g, "").toUpperCase())
    .pipe(z.string().regex(/^[0-9A-F]{16}$/, "קוד הזמנה הוא 16 תווים"))
    .safeParse(formData.get("code"));
  if (!code.success) return { error: code.error.issues[0]?.message };
  const { data: buildingId, error } = await s.supabase.rpc("claim_apartment", { p_invite_code: code.data });
  if (error || !buildingId) return { error: friendlyDbError(error) };
  await selectBuilding(buildingId);
  redirect("/dashboard");
}

const residentRow = z.object({
  apartment_number: z.string().trim().min(1).max(20),
  floor: z.number().int().min(-10).max(200).nullable().optional(),
  resident_name: z.string().trim().max(120).nullable().optional(),
  resident_phone: z.string().trim().max(30).nullable().optional(),
});

export async function saveResidents(rowsJson: string): Promise<ActionState> {
  const s = await getSession();
  if (!s?.current) return { error: "נדרשת התחברות" };
  if (s.current.role !== "admin" && s.current.role !== "treasurer") return { error: "רק חברי ועד" };

  let rows: z.infer<typeof residentRow>[];
  try {
    const r = z.array(residentRow).min(1).max(2000).safeParse(JSON.parse(rowsJson));
    if (!r.success) return { error: "יש שורות לא תקינות ברשימה." };
    rows = r.data;
  } catch {
    return { error: "נתונים לא תקינים" };
  }

  const seen = new Set<string>();
  const insert = [];
  for (const r of rows) {
    if (seen.has(r.apartment_number)) return { error: `מספר דירה ${r.apartment_number} מופיע פעמיים.` };
    seen.add(r.apartment_number);
    const phone = r.resident_phone ? normalizePhone(r.resident_phone) : null;
    if (r.resident_phone && !phone) return { error: `טלפון לא תקין בדירה ${r.apartment_number}.` };
    insert.push({
      building_id: s.current.building_id,
      apartment_number: r.apartment_number,
      floor: r.floor ?? null,
      resident_name: r.resident_name || null,
      resident_phone: phone,
    });
  }

  // Skip apartments that already exist (e.g. the admin's own apartment).
  const { data: existing } = await s.supabase
    .from("apartments")
    .select("apartment_number")
    .eq("building_id", s.current.building_id);
  const existingSet = new Set((existing ?? []).map((e) => e.apartment_number));
  const fresh = insert.filter((r) => !existingSet.has(r.apartment_number));
  if (fresh.length === 0) return { ok: true, message: "כל הדירות כבר קיימות." };

  const { error } = await s.supabase.from("apartments").insert(fresh);
  if (error) return { error: friendlyDbError(error) };
  return { ok: true, message: `נוספו ${fresh.length} דירות.` };
}
