export const MAX_BODY_BYTES = 64 * 1024;

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

/** Reads the raw body with a hard size cap (rejects oversized payloads). */
export async function readRawBody(req: Request, max = MAX_BODY_BYTES): Promise<string | null> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > max) return null;
  const buf = new Uint8Array(await req.arrayBuffer());
  if (buf.byteLength > max) return null;
  return new TextDecoder().decode(buf);
}

/** Strips control characters and HTML-significant characters, trims, caps length. */
export function sanitizeText(input: string, max = 2000): string {
  return input
    // deno-lint-ignore no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, max);
}

/** Parses `a[b][c]=v` form bodies into nested objects (Grow posts this way). */
export function parseNestedForm(raw: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of new URLSearchParams(raw)) {
    const parts = key.split(/\[|\]/).filter(Boolean);
    if (parts.length === 0) continue;
    // deno-lint-ignore no-explicit-any
    let node: any = out;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      if (p === "__proto__" || p === "constructor" || p === "prototype") return {};
      if (typeof node[p] !== "object" || node[p] === null) node[p] = {};
      node = node[p];
    }
    const last = parts[parts.length - 1];
    if (last === "__proto__" || last === "constructor" || last === "prototype") return {};
    node[last] = value;
  }
  return out;
}
