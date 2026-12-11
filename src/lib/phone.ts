/** Normalises an Israeli phone number to the DB format (+972XXXXXXXXX) or null. */
export function normalizePhone(input: string | null | undefined): string | null {
  if (!input) return null;
  const digits = input.replace(/\D/g, "");
  if (!digits) return null;
  const intl = digits.startsWith("0") ? `972${digits.slice(1)}` : digits;
  return /^[0-9]{9,15}$/.test(intl) ? `+${intl}` : null;
}

export function displayPhone(p: string | null): string {
  if (!p) return "";
  const d = p.replace(/\D/g, "");
  return d.startsWith("972") ? `0${d.slice(3)}` : d;
}
