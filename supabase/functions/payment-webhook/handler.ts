import { z } from "../_shared/deps.ts";
import { timingSafeEqual } from "../_shared/crypto.ts";
import { json, parseNestedForm, readRawBody } from "../_shared/http.ts";

const str = z.union([z.string(), z.number()]).transform(String);

/** Grow server-to-server callback (posted as form fields, sometimes JSON). */
export const growCallbackSchema = z.object({
  status: str,
  data: z.object({
    transactionId: str.pipe(z.string().regex(/^[0-9A-Za-z_-]{1,100}$/)),
    sum: str.pipe(z.string().regex(/^\d{1,9}(\.\d{1,2})?$/)),
    statusCode: str.optional(),
    asmachta: str.optional(),
    processId: str.optional(),
    processToken: str.optional(),
    transactionToken: str.optional(),
    customFields: z.object({ cField1: z.uuid() }).loose(),
  }).loose(),
}).loose();

export type RecordResult =
  | "recorded" | "duplicate" | "already_paid" | "not_found" | "invalid_status" | "amount_mismatch";

export interface PaymentDeps {
  secret: string | undefined;
  recordPayment(requestId: string, transactionId: string, amount: number): Promise<RecordResult>;
  approve(data: Record<string, unknown>): Promise<void>;
}

export function createPaymentHandler(deps: PaymentDeps) {
  return async (req: Request): Promise<Response> => {
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (!deps.secret || deps.secret.length < 24) return json({ error: "not_configured" }, 503);

    // Grow does not sign callbacks: authenticate with a long secret in the notify URL
    // (or header), compared in constant time. Amount + request id are then verified in SQL.
    const url = new URL(req.url);
    const token = req.headers.get("x-webhook-token") ?? url.searchParams.get("token") ?? "";
    if (!timingSafeEqual(token, deps.secret)) return json({ error: "unauthorized" }, 401);

    const raw = await readRawBody(req);
    if (raw === null) return json({ error: "payload_too_large" }, 413);

    let body: unknown;
    try {
      const ct = req.headers.get("content-type") ?? "";
      body = ct.includes("application/json") ? JSON.parse(raw) : parseNestedForm(raw);
    } catch {
      return json({ error: "invalid_body" }, 400);
    }

    const parsed = growCallbackSchema.safeParse(body);
    if (!parsed.success) return json({ error: "invalid_payload" }, 400);
    const { status, data } = parsed.data;

    // Only successful charges credit the fund (status 1; statusCode 2 = paid when present).
    if (status !== "1" || (data.statusCode !== undefined && data.statusCode !== "2")) {
      return json({ ok: true, ignored: "not_successful" });
    }

    const result = await deps.recordPayment(data.customFields.cField1, data.transactionId, Number(data.sum));
    switch (result) {
      case "recorded":
        await deps.approve(data);
        return json({ ok: true, result });
      case "duplicate":
      case "already_paid":
        return json({ ok: true, result });
      default:
        console.warn("payment-webhook: rejected", result);
        return json({ ok: false, result }, 422);
    }
  };
}
