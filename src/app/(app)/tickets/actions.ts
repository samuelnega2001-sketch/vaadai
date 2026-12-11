"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { type ActionState, friendlyDbError } from "@/lib/action";
import { triageTicket } from "@/lib/gemini";
import { rateLimit } from "@/lib/rate-limit";
import { requireMembership } from "@/lib/session";

const ticketSchema = z.object({
  title: z.string().trim().min(3, "כותרת קצרה מדי").max(160),
  description: z.string().trim().max(4000).optional().default(""),
  urgency: z.enum(["auto", "low", "medium", "high", "critical"]).default("auto"),
});

export async function createTicket(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await requireMembership();
  if (!rateLimit(`ticket:${s.userId}`, 10, 60 * 60 * 1000)) return { error: "יותר מדי פניות. נסו שוב מאוחר יותר." };
  const parsed = ticketSchema.safeParse({
    title: formData.get("title"),
    description: formData.get("description") ?? "",
    urgency: formData.get("urgency") ?? "auto",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "נתונים לא תקינים" };
  const d = parsed.data;

  let category = "general";
  let urgency: "low" | "medium" | "high" | "critical" = d.urgency === "auto" ? "medium" : d.urgency;
  let triaged = false;
  try {
    // AI triage (best effort): suggests category, and urgency when the resident chose "auto".
    const t = await triageTicket(d.title, d.description);
    category = t.category;
    if (d.urgency === "auto") urgency = t.urgency;
    triaged = true;
  } catch {
    // No API key or AI failure: keep defaults.
  }

  const { error } = await s.supabase.from("maintenance_tickets").insert({
    building_id: s.current.building_id,
    reported_by: s.userId,
    title: d.title,
    description: d.description || null,
    category,
    urgency,
  });
  if (error) return { error: friendlyDbError(error) };
  revalidatePath("/tickets");
  return { ok: true, message: triaged ? "הפנייה נפתחה וסווגה אוטומטית." : "הפנייה נפתחה." };
}

export async function setTicketStatus(formData: FormData): Promise<void> {
  const s = await requireMembership();
  if (!s.isStaff) return;
  const input = z
    .object({ id: z.uuid(), status: z.enum(["open", "in_progress", "resolved", "closed"]) })
    .safeParse(Object.fromEntries(formData));
  if (!input.success) return;
  await s.supabase
    .from("maintenance_tickets")
    .update({ status: input.data.status })
    .eq("id", input.data.id)
    .eq("building_id", s.current.building_id);
  revalidatePath("/tickets");
}
