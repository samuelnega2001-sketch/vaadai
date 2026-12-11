"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { type ActionState, friendlyDbError } from "@/lib/action";
import { requireMembership } from "@/lib/session";

export async function generateBilling(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await requireMembership();
  if (!s.isStaff) return { error: "רק חברי ועד" };
  const month = z.string().regex(/^\d{4}-\d{2}$/).safeParse(formData.get("month"));
  if (!month.success) return { error: "חודש לא תקין" };
  const { data, error } = await s.supabase.rpc("generate_building_billing", {
    p_building_id: s.current.building_id,
    p_month: `${month.data}-01`,
  });
  if (error) return { error: friendlyDbError(error) };
  revalidatePath("/payments");
  return { ok: true, message: data ? `נוצרו ${data} חיובים חדשים.` : "כל החיובים לחודש זה כבר קיימים." };
}

/** Manual status change (cash / bank transfer / cancellation). Audited by DB trigger. */
export async function setPaymentStatus(formData: FormData): Promise<void> {
  const s = await requireMembership();
  if (!s.isStaff) return;
  const input = z
    .object({ id: z.uuid(), status: z.enum(["paid", "pending", "cancelled"]) })
    .safeParse(Object.fromEntries(formData));
  if (!input.success) return;
  await s.supabase
    .from("payment_requests")
    .update({ status: input.data.status })
    .eq("id", input.data.id)
    .eq("building_id", s.current.building_id);
  revalidatePath("/payments");
  revalidatePath("/dashboard");
}
