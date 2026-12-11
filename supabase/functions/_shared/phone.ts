/** Israeli phone normaliser, mirrors private.normalize_il_phone in SQL. */
export function normalizeIlPhone(phone: string): string | null {
  const d = phone.replace(/\D/g, "");
  if (!d) return null;
  return d.startsWith("0") ? `972${d.slice(1)}` : d;
}

/** Anti-Spam Law s.30A: opt-out keywords (Hebrew + English, case-insensitive). */
const OPT_OUT = new Set(["הסר", "הסרה", "הסירו", "הסר אותי", "stop", "unsubscribe", "remove"]);

export function isOptOutMessage(text: string): boolean {
  const t = text.trim().toLowerCase().replace(/[.!?,\s]+$/g, "").replace(/\s+/g, " ");
  return OPT_OUT.has(t);
}
