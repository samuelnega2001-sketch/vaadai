"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { type ActionState, friendlyDbError } from "@/lib/action";
import { normalizePhone } from "@/lib/phone";
import { requireMembership } from "@/lib/session";

const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;
const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"];

export async function setWhatsAppConsent(formData: FormData): Promise<void> {
  const s = await requireMembership();
  const input = z
    .object({ apartment_id: z.uuid(), opt_in: z.enum(["true", "false"]) })
    .safeParse(Object.fromEntries(formData));
  if (!input.success) return;
  await s.supabase.rpc("set_whatsapp_consent", {
    p_apartment_id: input.data.apartment_id,
    p_opt_in: input.data.opt_in === "true",
  });
  revalidatePath("/dashboard");
}

const expenseSchema = z.object({
  vendor_name: z.string().trim().min(1, "שם ספק חובה").max(160),
  amount: z.coerce.number().positive("סכום חייב להיות חיובי").max(10_000_000),
  expense_date: z.iso.date(),
  category: z.string().trim().min(1).max(60),
  description: z.string().trim().max(2000).optional().or(z.literal("")),
  is_ai_parsed: z.enum(["true", "false"]).optional(),
});

export async function addExpense(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await requireMembership();
  if (!s.isStaff) return { error: "רק חברי ועד יכולים להוסיף הוצאות." };

  const parsed = expenseSchema.safeParse({
    vendor_name: formData.get("vendor_name"),
    amount: formData.get("amount"),
    expense_date: formData.get("expense_date"),
    category: formData.get("category"),
    description: formData.get("description") ?? "",
    is_ai_parsed: formData.get("is_ai_parsed") ?? "false",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "נתונים לא תקינים" };

  const expenseId = crypto.randomUUID();
  let receiptPath: string | null = null;
  const file = formData.get("receipt");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_RECEIPT_BYTES) return { error: "הקובץ גדול מ-10MB." };
    if (!RECEIPT_TYPES.includes(file.type)) return { error: "סוג קובץ לא נתמך (תמונה או PDF בלבד)." };
    const ext = file.type === "application/pdf" ? "pdf" : file.type.split("/")[1];
    // Path convention enforced by storage RLS: {building_id}/{record_id}/{file}
    receiptPath = `${s.current.building_id}/${expenseId}/receipt.${ext}`;
    const { error } = await s.supabase.storage
      .from("receipts")
      .upload(receiptPath, file, { contentType: file.type, upsert: false });
    if (error) return { error: "העלאת הקבלה נכשלה." };
  }

  const { error } = await s.supabase.from("expenses").insert({
    id: expenseId,
    building_id: s.current.building_id,
    uploaded_by: s.userId,
    vendor_name: parsed.data.vendor_name,
    amount: parsed.data.amount,
    expense_date: parsed.data.expense_date,
    category: parsed.data.category,
    description: parsed.data.description || null,
    receipt_image_url: receiptPath,
    is_ai_parsed: parsed.data.is_ai_parsed === "true",
  });
  if (error) return { error: friendlyDbError(error) };

  revalidatePath("/dashboard");
  return { ok: true, message: "ההוצאה נרשמה והקופה עודכנה." };
}

const apartmentSchema = z.object({
  apartment_number: z.string().trim().min(1, "מספר דירה חובה").max(20),
  floor: z.coerce.number().int().min(-10).max(200).optional(),
  resident_name: z.string().trim().max(120).optional(),
  resident_phone: z.string().trim().max(30).optional(),
  custom_monthly_fee: z.coerce.number().min(0).max(100_000).optional(),
});

export async function addApartment(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await requireMembership();
  if (!s.isStaff) return { error: "רק חברי ועד יכולים להוסיף דירות." };
  const raw = Object.fromEntries(
    ["apartment_number", "floor", "resident_name", "resident_phone", "custom_monthly_fee"].map((k) => [
      k,
      (formData.get(k) as string | null) || undefined,
    ]),
  );
  const parsed = apartmentSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "נתונים לא תקינים" };
  const phone = parsed.data.resident_phone ? normalizePhone(parsed.data.resident_phone) : null;
  if (parsed.data.resident_phone && !phone) return { error: "מספר טלפון לא תקין." };

  const { error } = await s.supabase.from("apartments").insert({
    building_id: s.current.building_id,
    apartment_number: parsed.data.apartment_number,
    floor: parsed.data.floor ?? null,
    resident_name: parsed.data.resident_name || null,
    resident_phone: phone,
    custom_monthly_fee: parsed.data.custom_monthly_fee ?? null,
  });
  if (error) return { error: friendlyDbError(error) };
  revalidatePath("/dashboard");
  return { ok: true, message: "הדירה נוספה. שלחו לדייר את קוד ההזמנה." };
}
