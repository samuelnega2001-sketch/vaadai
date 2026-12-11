import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { publicEnv } from "@/lib/env";

/**
 * Client for requests that send an email link (sign-up confirmation, password
 * reset). It uses the implicit flow so the link carries the session in the URL
 * hash and works in any browser on the device, not only the one that asked for
 * it (PKCE would need the code verifier stored in the requesting browser).
 * AuthLinkHandler stores the session from the hash in the app's cookie client.
 */
export function createEmailLinkClient() {
  return createClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      auth: {
        flowType: "implicit",
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
}
