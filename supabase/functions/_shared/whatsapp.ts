export interface WhatsAppConfig {
  token?: string;
  phoneNumberId?: string;
  graphVersion?: string;
}

export type SendResult = { ok: true } | { ok: false; reason: string };

/** Sends a WhatsApp message via Meta Cloud API. No-op (ok:false) when not configured. */
export async function sendWhatsApp(
  cfg: WhatsAppConfig,
  to: string,
  message:
    | { kind: "text"; body: string }
    | { kind: "template"; name: string; lang: string; params: string[] },
  fetchImpl: typeof fetch = fetch,
): Promise<SendResult> {
  if (!cfg.token || !cfg.phoneNumberId) return { ok: false, reason: "whatsapp_not_configured" };
  const payload = message.kind === "text"
    ? { messaging_product: "whatsapp", to, type: "text", text: { body: message.body } }
    : {
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name: message.name,
        language: { code: message.lang },
        components: [{ type: "body", parameters: message.params.map((text) => ({ type: "text", text })) }],
      },
    };
  try {
    const res = await fetchImpl(
      `https://graph.facebook.com/${cfg.graphVersion ?? "v21.0"}/${cfg.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${cfg.token}`, "content-type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8000),
      },
    );
    return res.ok ? { ok: true } : { ok: false, reason: `http_${res.status}` };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.name : "error" };
  }
}

export const OPT_OUT_FOOTER = "להסרה מתזכורות השב/י: הסר";
