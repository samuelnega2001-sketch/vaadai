import { ledger, serviceClient } from "../_shared/db.ts";
import { triageTicket } from "../_shared/gemini.ts";
import { sendWhatsApp } from "../_shared/whatsapp.ts";
import { createWhatsAppHandler } from "./handler.ts";

const db = serviceClient();
const wa = {
  token: Deno.env.get("WHATSAPP_TOKEN"),
  phoneNumberId: Deno.env.get("WHATSAPP_PHONE_NUMBER_ID"),
};

Deno.serve(createWhatsAppHandler({
  appSecret: Deno.env.get("WHATSAPP_APP_SECRET"),
  verifyToken: Deno.env.get("WHATSAPP_VERIFY_TOKEN"),
  ledger: ledger(db),
  async optOut(phone) {
    const { data, error } = await db.rpc("whatsapp_opt_out", { p_phone: phone });
    if (error) throw error;
    return Number(data ?? 0);
  },
  async lookup(phone) {
    const { data, error } = await db.rpc("whatsapp_lookup", { p_phone: phone });
    if (error) throw error;
    return data ?? [];
  },
  async createTicket(t) {
    const { error } = await db.from("maintenance_tickets").insert(t);
    if (error) throw error;
  },
  triage: (text) => triageTicket(text, Deno.env.get("GEMINI_API_KEY")),
  async reply(to, body) {
    await sendWhatsApp(wa, to, { kind: "text", body });
  },
}));
