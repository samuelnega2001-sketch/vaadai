import { NextResponse, type NextRequest } from "next/server";

import { requireStaffForAi } from "@/lib/api-auth";
import { AiUnavailableError, parseReceipt } from "@/lib/gemini";

const MAX = 10 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"];

export async function POST(request: NextRequest) {
  const auth = await requireStaffForAi("receipt");
  if (auth.error) return auth.error;

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "לא התקבל קובץ" }, { status: 400 });
  }
  if (file.size > MAX) return NextResponse.json({ error: "הקובץ גדול מ-10MB" }, { status: 413 });
  if (!TYPES.includes(file.type)) return NextResponse.json({ error: "סוג קובץ לא נתמך" }, { status: 415 });

  try {
    const data = Buffer.from(await file.arrayBuffer()).toString("base64");
    return NextResponse.json(await parseReceipt(data, file.type));
  } catch (e) {
    if (e instanceof AiUnavailableError) {
      return NextResponse.json({ error: "פענוח AI לא הוגדר (חסר GEMINI_API_KEY)." }, { status: 503 });
    }
    return NextResponse.json({ error: "לא הצלחנו לפענח את הקבלה. מלאו ידנית." }, { status: 502 });
  }
}
