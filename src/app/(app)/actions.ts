"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { BUILDING_COOKIE, getSession } from "@/lib/session";

export async function switchBuilding(formData: FormData) {
  const id = z.uuid().safeParse(formData.get("building_id"));
  const s = await getSession();
  if (!id.success || !s?.memberships.some((m) => m.building_id === id.data)) return;
  (await cookies()).set(BUILDING_COOKIE, id.data, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
}
