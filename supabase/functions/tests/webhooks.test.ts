import { assert, assertEquals } from "jsr:@std/assert@1";
import { hmacSha256Hex, timingSafeEqual } from "../_shared/crypto.ts";
import { parseNestedForm, sanitizeText } from "../_shared/http.ts";
import { isOptOutMessage, normalizeIlPhone } from "../_shared/phone.ts";
import { createWhatsAppHandler, MSG, type WhatsAppDeps } from "../whatsapp-webhook/handler.ts";
import { createPaymentHandler, type RecordResult } from "../payment-webhook/handler.ts";
import { createBillingHandler, reminderText, type ReminderTarget } from "../generate-monthly-billing/handler.ts";
import type { WebhookLedger } from "../_shared/db.ts";

const SECRET = "test-app-secret-0123456789abcdef";

function memLedger(): WebhookLedger & { seen: Set<string> } {
  const seen = new Set<string>();
  return {
    seen,
    claim(p, id) {
      const k = `${p}:${id}`;
      if (seen.has(k)) return Promise.resolve(false);
      seen.add(k);
      return Promise.resolve(true);
    },
    release(p, id) {
      seen.delete(`${p}:${id}`);
      return Promise.resolve();
    },
  };
}

// ---------------------------------------------------------------- helpers
Deno.test("phone normalisation and opt-out keywords", () => {
  assertEquals(normalizeIlPhone("052-222-2222"), "972522222222");
  assertEquals(normalizeIlPhone("+972 52 222 2222"), "972522222222");
  assertEquals(normalizeIlPhone("abc"), null);
  for (const t of ["הסר", " הסר ", "הסר!", "STOP", "Unsubscribe", "הסר אותי"]) assert(isOptOutMessage(t), t);
  for (const t of ["יש נזילה, לא להסר", "הסרתי את השלט", "stop the leak please"]) assert(!isOptOutMessage(t), t);
});

Deno.test("sanitizeText strips HTML brackets and control chars", () => {
  assertEquals(sanitizeText("<script>alert(1)</script>\u0000 שלום "), "scriptalert(1)/script שלום");
});

Deno.test("parseNestedForm builds objects and blocks prototype pollution", () => {
  const o = parseNestedForm("status=1&data[transactionId]=55&data[customFields][cField1]=abc");
  assertEquals(o, { status: "1", data: { transactionId: "55", customFields: { cField1: "abc" } } });
  assertEquals(parseNestedForm("__proto__[polluted]=1"), {});
  assertEquals(({} as Record<string, unknown>).polluted, undefined);
});

Deno.test("timingSafeEqual", () => {
  assert(timingSafeEqual("abc", "abc"));
  assert(!timingSafeEqual("abc", "abd"));
  assert(!timingSafeEqual("abc", "abcd"));
});

// ---------------------------------------------------------------- WhatsApp
function waDeps(over: Partial<WhatsAppDeps> = {}) {
  const calls = { optOut: [] as string[], tickets: [] as unknown[], replies: [] as [string, string][] };
  const deps: WhatsAppDeps = {
    appSecret: SECRET,
    verifyToken: "verify-me",
    ledger: memLedger(),
    optOut: (p) => (calls.optOut.push(p), Promise.resolve(1)),
    lookup: (p) =>
      Promise.resolve(p === "972522222222"
        ? [{ apartment_id: "a1", building_id: "b1", resident_id: "u1", resident_name: "דנה", apartment_number: "2" }]
        : []),
    createTicket: (t) => (calls.tickets.push(t), Promise.resolve()),
    triage: () => Promise.resolve({ title: "נזילה בחדר המדרגות", category: "plumbing", urgency: "high" }),
    reply: (to, body) => (calls.replies.push([to, body]), Promise.resolve()),
    ...over,
  };
  return { deps, calls };
}

function waPayload(from: string, body: string, id = "wamid.A") {
  return JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{ id: "x", changes: [{ field: "messages", value: { messaging_product: "whatsapp", messages: [{ id, from, timestamp: "1", type: "text", text: { body } }] } }] }],
  });
}

async function signedReq(body: string, secret = SECRET) {
  return new Request("https://fn.local/whatsapp-webhook", {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": `sha256=${await hmacSha256Hex(secret, body)}` },
    body,
  });
}

Deno.test("whatsapp: GET verification handshake", async () => {
  const h = createWhatsAppHandler(waDeps().deps);
  const ok = await h(new Request("https://fn.local/?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=12345"));
  assertEquals(ok.status, 200);
  assertEquals(await ok.text(), "12345");
  const bad = await h(new Request("https://fn.local/?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1"));
  assertEquals(bad.status, 403);
  const xss = await h(new Request("https://fn.local/?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=%3Cscript%3E"));
  assertEquals(xss.status, 403);
});

Deno.test("whatsapp: rejects missing / wrong signature", async () => {
  const { deps, calls } = waDeps();
  const h = createWhatsAppHandler(deps);
  const body = waPayload("972522222222", "הסר");
  const none = await h(new Request("https://fn.local/", { method: "POST", body }));
  assertEquals(none.status, 401);
  const wrong = await h(await signedReq(body, "another-secret-xxxxxxxxxxxxxxxx"));
  assertEquals(wrong.status, 401);
  assertEquals(calls.optOut.length, 0);
});

Deno.test("whatsapp: fails closed when app secret is not configured", async () => {
  const h = createWhatsAppHandler(waDeps({ appSecret: undefined }).deps);
  assertEquals((await h(await signedReq(waPayload("972522222222", "הסר")))).status, 503);
});

Deno.test("whatsapp: rejects invalid payload (zod)", async () => {
  const h = createWhatsAppHandler(waDeps().deps);
  const res = await h(await signedReq(JSON.stringify({ object: "page", entry: [] })));
  assertEquals(res.status, 400);
  const bad = await h(await signedReq(waPayload("not-a-phone'; drop table", "hi")));
  assertEquals(bad.status, 400);
});

Deno.test("whatsapp: הסר opts out and confirms (Anti-Spam Law s.30A)", async () => {
  const { deps, calls } = waDeps();
  const res = await createWhatsAppHandler(deps)(await signedReq(waPayload("972522222222", "הסר")));
  assertEquals(res.status, 200);
  assertEquals(calls.optOut, ["972522222222"]);
  assertEquals(calls.replies, [["972522222222", MSG.optedOut]]);
  assertEquals(calls.tickets.length, 0);
});

Deno.test("whatsapp: duplicate delivery is processed once (idempotency)", async () => {
  const { deps, calls } = waDeps();
  const h = createWhatsAppHandler(deps);
  await h(await signedReq(waPayload("972522222222", "יש נזילה", "wamid.DUP")));
  await h(await signedReq(waPayload("972522222222", "יש נזילה", "wamid.DUP")));
  assertEquals(calls.tickets.length, 1);
});

Deno.test("whatsapp: known resident message becomes a triaged, sanitised ticket", async () => {
  const { deps, calls } = waDeps();
  await createWhatsAppHandler(deps)(await signedReq(waPayload("972522222222", "<b>נזילה</b> בקומה 3")));
  assertEquals(calls.tickets, [{
    building_id: "b1",
    reported_by: "u1",
    title: "נזילה בחדר המדרגות",
    description: "דירה 2 (וואטסאפ): bנזילה/b בקומה 3",
    category: "plumbing",
    urgency: "high",
  }]);
});

Deno.test("whatsapp: unknown sender is ignored (no PII stored)", async () => {
  const { deps, calls } = waDeps();
  const res = await createWhatsAppHandler(deps)(await signedReq(waPayload("972599999999", "שלום")));
  assertEquals(res.status, 200);
  assertEquals(calls.tickets.length + calls.replies.length, 0);
});

Deno.test("whatsapp: processing failure releases the event for retry", async () => {
  const ledger = memLedger();
  const { deps } = waDeps({ ledger, createTicket: () => Promise.reject(new Error("db down")) });
  const res = await createWhatsAppHandler(deps)(await signedReq(waPayload("972522222222", "תקלה", "wamid.F")));
  assertEquals(res.status, 500);
  assert(!ledger.seen.has("whatsapp:wamid.F"));
});

Deno.test("whatsapp: oversized body rejected", async () => {
  const h = createWhatsAppHandler(waDeps().deps);
  const res = await h(await signedReq("x".repeat(70 * 1024)));
  assertEquals(res.status, 413);
});

// ---------------------------------------------------------------- Payment
const PAY_SECRET = "pay-secret-0123456789abcdefghij";
const REQ_ID = "6f1c7a8e-2b3d-4e5f-8a9b-0c1d2e3f4a5b";

function payDeps(result: RecordResult = "recorded") {
  const calls = { record: [] as unknown[][], approved: 0 };
  return {
    calls,
    deps: {
      secret: PAY_SECRET,
      recordPayment: (...a: [string, string, number]) => (calls.record.push(a), Promise.resolve(result)),
      approve: () => (calls.approved++, Promise.resolve()),
    },
  };
}

function growForm(over: Record<string, string> = {}) {
  return new URLSearchParams({
    status: "1",
    "data[transactionId]": "987654",
    "data[sum]": "350.00",
    "data[statusCode]": "2",
    "data[customFields][cField1]": REQ_ID,
    ...over,
  }).toString();
}

function payReq(body: string, token = PAY_SECRET, ct = "application/x-www-form-urlencoded") {
  return new Request(`https://fn.local/payment-webhook?token=${encodeURIComponent(token)}`, {
    method: "POST",
    headers: { "content-type": ct },
    body,
  });
}

Deno.test("payment: wrong or missing token rejected", async () => {
  const { deps, calls } = payDeps();
  const h = createPaymentHandler(deps);
  assertEquals((await h(payReq(growForm(), "wrong"))).status, 401);
  assertEquals((await h(payReq(growForm(), ""))).status, 401);
  assertEquals(calls.record.length, 0);
});

Deno.test("payment: fails closed without a strong secret", async () => {
  const { deps } = payDeps();
  const res = await createPaymentHandler({ ...deps, secret: "short" })(payReq(growForm(), "short"));
  assertEquals(res.status, 503);
});

Deno.test("payment: valid form callback records once and approves", async () => {
  const { deps, calls } = payDeps();
  const res = await createPaymentHandler(deps)(payReq(growForm()));
  assertEquals(res.status, 200);
  assertEquals(calls.record, [[REQ_ID, "987654", 350]]);
  assertEquals(calls.approved, 1);
});

Deno.test("payment: JSON callback supported", async () => {
  const { deps, calls } = payDeps();
  const body = JSON.stringify({ status: 1, data: { transactionId: 55, sum: 120, customFields: { cField1: REQ_ID } } });
  const res = await createPaymentHandler(deps)(payReq(body, PAY_SECRET, "application/json"));
  assertEquals(res.status, 200);
  assertEquals(calls.record, [[REQ_ID, "55", 120]]);
});

Deno.test("payment: duplicate is acknowledged without re-approving", async () => {
  const { deps, calls } = payDeps("duplicate");
  const res = await createPaymentHandler(deps)(payReq(growForm()));
  assertEquals(res.status, 200);
  assertEquals(calls.approved, 0);
});

Deno.test("payment: amount mismatch is rejected", async () => {
  const { deps } = payDeps("amount_mismatch");
  assertEquals((await createPaymentHandler(deps)(payReq(growForm()))).status, 422);
});

Deno.test("payment: failed charge is ignored", async () => {
  const { deps, calls } = payDeps();
  const res = await createPaymentHandler(deps)(payReq(growForm({ "data[statusCode]": "3" })));
  assertEquals(res.status, 200);
  assertEquals(calls.record.length, 0);
});

Deno.test("payment: malicious fields rejected by zod", async () => {
  const { deps, calls } = payDeps();
  const h = createPaymentHandler(deps);
  assertEquals((await h(payReq(growForm({ "data[customFields][cField1]": "1' or '1'='1" })))).status, 400);
  assertEquals((await h(payReq(growForm({ "data[sum]": "-5" })))).status, 400);
  assertEquals((await h(payReq(growForm({ "data[transactionId]": "<script>" })))).status, 400);
  assertEquals(calls.record.length, 0);
});

// ---------------------------------------------------------------- Billing
const CRON = "cron-secret-0123456789abcdefghij";
const target: ReminderTarget = {
  payment_request_id: REQ_ID,
  phone: "972522222222",
  resident_name: "דנה",
  building_name: "הרצל 1",
  amount: 350,
  billing_month: "2027-01-01",
  payment_link: "https://pay.example/x",
};

function billingDeps() {
  const calls = { generate: [] as (string | null)[], sent: 0, marked: 0 };
  const ledger = memLedger();
  return {
    calls,
    deps: {
      cronSecret: CRON,
      ledger,
      today: () => "2027-01-05",
      generate: (m: string | null) => (calls.generate.push(m), Promise.resolve(4)),
      ensurePaymentLinks: () => Promise.resolve(0),
      reminderTargets: () => Promise.resolve([target]),
      sendReminder: () => (calls.sent++, Promise.resolve(true)),
      markReminded: () => (calls.marked++, Promise.resolve()),
    },
  };
}

function cronReq(body = "{}", secret = CRON) {
  return new Request("https://fn.local/generate-monthly-billing", {
    method: "POST",
    headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
    body,
  });
}

Deno.test("billing: requires the cron secret", async () => {
  const { deps, calls } = billingDeps();
  assertEquals((await createBillingHandler(deps)(cronReq("{}", "nope"))).status, 401);
  assertEquals(calls.generate.length, 0);
});

Deno.test("billing: validates input strictly", async () => {
  const { deps } = billingDeps();
  const h = createBillingHandler(deps);
  assertEquals((await h(cronReq(JSON.stringify({ month: "January" })))).status, 400);
  assertEquals((await h(cronReq(JSON.stringify({ extra: 1 })))).status, 400);
});

Deno.test("billing: generates, reminds once per day", async () => {
  const { deps, calls } = billingDeps();
  const h = createBillingHandler(deps);
  const r1 = await (await h(cronReq(JSON.stringify({ month: "2027-01-01" })))).json();
  assertEquals(r1, { ok: true, created: 4, payment_links: 0, reminded: 1, reminders_skipped: false });
  const r2 = await (await h(cronReq())).json();
  assertEquals(r2.reminded, 0);
  assertEquals(r2.reminders_skipped, true);
  assertEquals(calls.generate, ["2027-01-01", null]);
  assertEquals(calls.marked, 1);
});

Deno.test("billing: reminder text includes opt-out instruction", () => {
  const t = reminderText(target);
  assert(t.includes("הסר"));
  assert(t.includes("₪350.00"));
  assert(t.includes("https://pay.example/x"));
});
