import { ledger, serviceClient } from "../_shared/db.ts";
import { createPaymentLink, growConfigured } from "../_shared/grow.ts";
import { sendWhatsApp } from "../_shared/whatsapp.ts";
import { createBillingHandler, reminderText } from "./handler.ts";

const db = serviceClient();
const wa = {
  token: Deno.env.get("WHATSAPP_TOKEN"),
  phoneNumberId: Deno.env.get("WHATSAPP_PHONE_NUMBER_ID"),
};
const template = Deno.env.get("WHATSAPP_REMINDER_TEMPLATE"); // approved template name (outside 24h window)
const grow = {
  apiBase: Deno.env.get("GROW_API_BASE"),
  pageCode: Deno.env.get("GROW_PAGE_CODE"),
  userId: Deno.env.get("GROW_USER_ID"),
  notifyUrl: Deno.env.get("GROW_NOTIFY_URL"),
  successUrl: Deno.env.get("GROW_SUCCESS_URL"),
  cancelUrl: Deno.env.get("GROW_CANCEL_URL"),
};

Deno.serve(createBillingHandler({
  cronSecret: Deno.env.get("CRON_SECRET"),
  ledger: ledger(db),
  today: () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" }),
  async generate(month) {
    const { data, error } = await db.rpc("generate_monthly_billing", { p_month: month });
    if (error) throw error;
    return Number(data ?? 0);
  },
  async ensurePaymentLinks() {
    if (!growConfigured(grow)) return 0;
    const { data, error } = await db
      .from("payment_requests")
      .select("id, amount, billing_month, apartments(resident_name, resident_phone), buildings(name)")
      .in("status", ["pending", "overdue"])
      .is("payment_link", null)
      .limit(500);
    if (error) throw error;
    let n = 0;
    for (const r of data ?? []) {
      // deno-lint-ignore no-explicit-any
      const apt: any = Array.isArray(r.apartments) ? r.apartments[0] : r.apartments;
      // deno-lint-ignore no-explicit-any
      const b: any = Array.isArray(r.buildings) ? r.buildings[0] : r.buildings;
      const link = await createPaymentLink(grow, {
        id: r.id,
        amount: Number(r.amount),
        description: `דמי ועד ${String(r.billing_month).slice(0, 7)} - ${b?.name ?? ""}`,
        fullName: apt?.resident_name,
        phone: apt?.resident_phone,
      });
      if (link) {
        await db.from("payment_requests").update({ payment_link: link }).eq("id", r.id).is("payment_link", null);
        n++;
      }
    }
    return n;
  },
  async reminderTargets() {
    const { data, error } = await db.rpc("billing_reminder_targets", { p_max_reminders: 3 });
    if (error) throw error;
    return data ?? [];
  },
  async sendReminder(t) {
    const r = template
      ? await sendWhatsApp(wa, t.phone, {
        kind: "template",
        name: template,
        lang: "he",
        params: [t.resident_name ?? "", t.building_name, t.billing_month.slice(0, 7), Number(t.amount).toFixed(2), t.payment_link ?? "-"],
      })
      : await sendWhatsApp(wa, t.phone, { kind: "text", body: reminderText(t) });
    return r.ok;
  },
  async markReminded(id) {
    const { error } = await db.rpc("mark_reminder_sent", { p_request_id: id });
    if (error) throw error;
  },
}));
