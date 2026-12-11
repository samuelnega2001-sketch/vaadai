import { z } from "../_shared/deps.ts";
import { timingSafeEqual, verifyMetaSignature } from "../_shared/crypto.ts";
import { json, readRawBody, sanitizeText } from "../_shared/http.ts";
import { isOptOutMessage, normalizeIlPhone } from "../_shared/phone.ts";
import type { Triage } from "../_shared/gemini.ts";
import type { ApartmentMatch, WebhookLedger } from "../_shared/db.ts";

const messageSchema = z.object({
  id: z.string().min(1).max(200),
  from: z.string().regex(/^[0-9]{8,15}$/),
  type: z.string(),
  text: z.object({ body: z.string().max(4096) }).optional(),
});

export const payloadSchema = z.object({
  object: z.literal("whatsapp_business_account"),
  entry: z.array(z.object({
    changes: z.array(z.object({
      value: z.object({ messages: z.array(messageSchema).max(100).optional() }).loose(),
    }).loose()).max(100),
  }).loose()).max(100),
});

export interface WhatsAppDeps {
  appSecret: string | undefined;
  verifyToken: string | undefined;
  ledger: WebhookLedger;
  optOut(phone: string): Promise<number>;
  lookup(phone: string): Promise<ApartmentMatch[]>;
  createTicket(t: {
    building_id: string;
    reported_by: string | null;
    title: string;
    description: string;
    category: string;
    urgency: Triage["urgency"];
  }): Promise<void>;
  triage(text: string): Promise<Triage>;
  reply(to: string, body: string): Promise<void>;
}

export const MSG = {
  optedOut: "הוסרת מרשימת התזכורות האוטומטיות של ועד הבית. ניתן להצטרף מחדש בכל עת דרך האפליקציה.",
  ticketOpened: (title: string) => `תודה! פתחנו קריאת שירות לוועד: "${title}". נעדכן כשתטופל.`,
};

export function createWhatsAppHandler(deps: WhatsAppDeps) {
  return async (req: Request): Promise<Response> => {
    const url = new URL(req.url);

    // Meta subscription handshake.
    if (req.method === "GET") {
      const token = url.searchParams.get("hub.verify_token") ?? "";
      const challenge = url.searchParams.get("hub.challenge") ?? "";
      if (
        url.searchParams.get("hub.mode") === "subscribe" && deps.verifyToken &&
        timingSafeEqual(token, deps.verifyToken) && /^[0-9A-Za-z_-]{1,128}$/.test(challenge)
      ) {
        return new Response(challenge, { status: 200, headers: { "content-type": "text/plain" } });
      }
      return json({ error: "forbidden" }, 403);
    }
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (!deps.appSecret) return json({ error: "not_configured" }, 503);

    const raw = await readRawBody(req);
    if (raw === null) return json({ error: "payload_too_large" }, 413);
    if (!(await verifyMetaSignature(deps.appSecret, raw, req.headers.get("x-hub-signature-256")))) {
      return json({ error: "invalid_signature" }, 401);
    }

    let parsed: z.infer<typeof payloadSchema>;
    try {
      const result = payloadSchema.safeParse(JSON.parse(raw));
      if (!result.success) return json({ error: "invalid_payload" }, 400);
      parsed = result.data;
    } catch {
      return json({ error: "invalid_json" }, 400);
    }

    const messages = parsed.entry.flatMap((e) => e.changes.flatMap((c) => c.value.messages ?? []));
    let processed = 0;
    for (const m of messages) {
      if (!(await deps.ledger.claim("whatsapp", m.id))) continue; // idempotency
      try {
        const phone = normalizeIlPhone(m.from);
        const text = m.type === "text" && m.text ? sanitizeText(m.text.body, 4000) : "";
        if (!phone || !text) continue;

        if (isOptOutMessage(text)) {
          await deps.optOut(phone);
          await deps.reply(phone, MSG.optedOut);
        } else {
          const [apt] = await deps.lookup(phone);
          if (!apt) continue; // unknown sender: do not store their data
          const t = await deps.triage(text);
          await deps.createTicket({
            building_id: apt.building_id,
            reported_by: apt.resident_id,
            title: sanitizeText(t.title, 160) || "פנייה מוואטסאפ",
            description: `דירה ${apt.apartment_number} (וואטסאפ): ${text}`.slice(0, 4000),
            category: t.category,
            urgency: t.urgency,
          });
          await deps.reply(phone, MSG.ticketOpened(t.title));
        }
        processed++;
      } catch (e) {
        await deps.ledger.release("whatsapp", m.id); // let Meta retry
        console.error("whatsapp-webhook: processing failed", e instanceof Error ? e.message : e);
        return json({ error: "processing_failed" }, 500);
      }
    }
    return json({ ok: true, processed });
  };
}
