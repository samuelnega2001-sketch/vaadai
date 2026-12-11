import { z } from "../_shared/deps.ts";
import { timingSafeEqual } from "../_shared/crypto.ts";
import { json, readRawBody } from "../_shared/http.ts";
import type { WebhookLedger } from "../_shared/db.ts";

export const billingRequestSchema = z.object({
  month: z.iso.date().optional(),
  remind: z.boolean().default(true),
}).strict();

export interface ReminderTarget {
  payment_request_id: string;
  phone: string;
  resident_name: string | null;
  building_name: string;
  amount: number;
  billing_month: string;
  payment_link: string | null;
}

export interface BillingDeps {
  cronSecret: string | undefined;
  ledger: WebhookLedger;
  today(): string; // YYYY-MM-DD, Asia/Jerusalem
  generate(month: string | null): Promise<number>;
  ensurePaymentLinks(): Promise<number>;
  reminderTargets(): Promise<ReminderTarget[]>;
  sendReminder(t: ReminderTarget): Promise<boolean>;
  markReminded(paymentRequestId: string): Promise<void>;
}

export function reminderText(t: ReminderTarget): string {
  const month = t.billing_month.slice(0, 7);
  const hello = t.resident_name ? `שלום ${t.resident_name},` : "שלום,";
  const pay = t.payment_link ? `\nלתשלום מאובטח: ${t.payment_link}` : "";
  return `${hello}\nתזכורת מוועד הבית "${t.building_name}": דמי ועד לחודש ${month} בסך ₪${
    Number(t.amount).toFixed(2)
  } טרם שולמו.${pay}\n\nלהסרה מתזכורות השב/י: הסר`;
}

export function createBillingHandler(deps: BillingDeps) {
  return async (req: Request): Promise<Response> => {
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (!deps.cronSecret || deps.cronSecret.length < 24) return json({ error: "not_configured" }, 503);
    const auth = req.headers.get("x-cron-secret") ??
      (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!timingSafeEqual(auth, deps.cronSecret)) return json({ error: "unauthorized" }, 401);

    const raw = await readRawBody(req, 4096);
    if (raw === null) return json({ error: "payload_too_large" }, 413);
    let input: z.infer<typeof billingRequestSchema>;
    try {
      const r = billingRequestSchema.safeParse(raw.trim() ? JSON.parse(raw) : {});
      if (!r.success) return json({ error: "invalid_payload" }, 400);
      input = r.data;
    } catch {
      return json({ error: "invalid_json" }, 400);
    }

    const created = await deps.generate(input.month ?? null);
    const links = await deps.ensurePaymentLinks();

    let reminded = 0;
    let skipped = false;
    if (input.remind) {
      // At most one reminder round per day, even if the cron fires twice.
      const key = `remind:${deps.today()}`;
      if (await deps.ledger.claim("billing", key)) {
        for (const t of await deps.reminderTargets()) {
          if (await deps.sendReminder(t)) {
            await deps.markReminded(t.payment_request_id);
            reminded++;
          }
        }
      } else {
        skipped = true;
      }
    }
    return json({ ok: true, created, payment_links: links, reminded, reminders_skipped: skipped });
  };
}
