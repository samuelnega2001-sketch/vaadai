import { createClient, type SupabaseClient } from "./deps.ts";

/** Service-role client. Runs only inside Edge Functions (key injected by Supabase). */
export function serviceClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Supabase service credentials missing");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export interface ApartmentMatch {
  apartment_id: string;
  building_id: string;
  resident_id: string | null;
  resident_name: string | null;
  apartment_number: string;
}

export interface WebhookLedger {
  /** true = first time this event is seen (caller should process it). */
  claim(provider: "whatsapp" | "payment" | "billing", eventId: string): Promise<boolean>;
  release(provider: "whatsapp" | "payment" | "billing", eventId: string): Promise<void>;
}

export function ledger(db: SupabaseClient): WebhookLedger {
  return {
    async claim(provider, eventId) {
      const { data, error } = await db
        .from("webhook_events")
        .upsert({ provider, event_id: eventId }, { onConflict: "provider,event_id", ignoreDuplicates: true })
        .select("id");
      if (error) throw error;
      return (data?.length ?? 0) > 0;
    },
    async release(provider, eventId) {
      await db.from("webhook_events").delete().eq("provider", provider).eq("event_id", eventId);
    },
  };
}
