/**
 * Grow (formerly Meshulam) "Light" payment-page API. Card data is entered only
 * on Grow's hosted page (PCI-DSS): we never see or store card numbers.
 */
export interface GrowConfig {
  apiBase?: string; // e.g. https://sandbox.meshulam.co.il/api/light/server/1.0
  pageCode?: string;
  userId?: string;
  notifyUrl?: string; // payment-webhook URL incl. ?token=
  successUrl?: string;
  cancelUrl?: string;
}

export function growConfigured(cfg: GrowConfig): cfg is Required<GrowConfig> {
  return Boolean(cfg.apiBase && cfg.pageCode && cfg.userId && cfg.notifyUrl && cfg.successUrl && cfg.cancelUrl);
}

export async function createPaymentLink(
  cfg: Required<GrowConfig>,
  req: { id: string; amount: number; description: string; fullName?: string | null; phone?: string | null },
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const form = new FormData();
  form.set("pageCode", cfg.pageCode);
  form.set("userId", cfg.userId);
  form.set("sum", req.amount.toFixed(2));
  form.set("description", req.description.slice(0, 100));
  form.set("successUrl", cfg.successUrl);
  form.set("cancelUrl", cfg.cancelUrl);
  form.set("notifyUrl", cfg.notifyUrl);
  form.set("cField1", req.id);
  if (req.fullName) form.set("pageField[fullName]", req.fullName);
  if (req.phone) form.set("pageField[phone]", req.phone.replace(/^972/, "0"));
  try {
    const res = await fetchImpl(`${cfg.apiBase}/createPaymentProcess`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const body = await res.json();
    const url = body?.data?.url;
    return typeof url === "string" && url.startsWith("https://") ? url : null;
  } catch {
    return null;
  }
}

/** Acknowledges a callback (Grow requires approveTransaction after each update). */
export async function approveTransaction(
  cfg: Pick<GrowConfig, "apiBase" | "pageCode">,
  data: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  if (!cfg.apiBase || !cfg.pageCode) return false;
  const form = new FormData();
  form.set("pageCode", cfg.pageCode);
  for (const [k, v] of Object.entries(data)) {
    if (typeof v === "string" || typeof v === "number") form.set(k, String(v));
  }
  try {
    const res = await fetchImpl(`${cfg.apiBase}/approveTransaction`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(10000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
