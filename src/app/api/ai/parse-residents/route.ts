import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { requireStaffForAi } from "@/lib/api-auth";
import { AiUnavailableError, parseResidentList } from "@/lib/gemini";
import { normalizePhone } from "@/lib/phone";

const bodySchema = z.object({ text: z.string().trim().min(3).max(20_000) });

export async function POST(request: NextRequest) {
  const auth = await requireStaffForAi("residents");
  if (auth.error) return auth.error;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "טקסט לא תקין" }, { status: 400 });

  try {
    const residents = await parseResidentList(parsed.data.text);
    return NextResponse.json({
      residents: residents.map((r) => ({
        apartment_number: r.apartment_number,
        floor: r.floor ?? null,
        resident_name: r.resident_name ?? null,
        resident_phone: normalizePhone(r.resident_phone) ?? null,
      })),
    });
  } catch (e) {
    if (e instanceof AiUnavailableError) {
      return NextResponse.json({ error: "פענוח AI לא הוגדר (חסר GEMINI_API_KEY)." }, { status: 503 });
    }
    return NextResponse.json({ error: "הפענוח נכשל. נסו שוב או הזינו ידנית." }, { status: 502 });
  }
}
