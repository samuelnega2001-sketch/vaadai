import { createBrowserClient } from "@supabase/ssr";

import type { Database } from "@/lib/database.types";
import { publicEnv } from "@/lib/env";

export function createClient() {
  return createBrowserClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      // Implicit flow: the email link signs in whichever browser opens it
      // (PKCE links only work in the browser that requested them).
      auth: { flowType: "implicit", detectSessionInUrl: true },
    },
  );
}
