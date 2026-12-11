import { serviceClient } from "../_shared/db.ts";
import { approveTransaction } from "../_shared/grow.ts";
import { createPaymentHandler, type RecordResult } from "./handler.ts";

const db = serviceClient();
const grow = { apiBase: Deno.env.get("GROW_API_BASE"), pageCode: Deno.env.get("GROW_PAGE_CODE") };

Deno.serve(createPaymentHandler({
  secret: Deno.env.get("PAYMENT_WEBHOOK_SECRET"),
  async recordPayment(requestId, transactionId, amount) {
    const { data, error } = await db.rpc("record_payment", {
      p_request_id: requestId,
      p_external_transaction_id: transactionId,
      p_amount: amount,
    });
    if (error) throw error;
    return data as RecordResult;
  },
  async approve(data) {
    await approveTransaction(grow, data);
  },
}));
