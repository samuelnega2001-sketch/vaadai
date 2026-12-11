import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { publicEnv } from "@/lib/env";

/**
 * Used only to REQUEST the sign-in email. Implicit flow means the email link
 * returns the session in the URL fragment, so it works in whichever browser
 * opens it (a PKCE link only works in the browser that asked for it).
 * The session itself is then stored by the cookie-based SSR client.
 */
export function createOtpClient() {
  return createClient<Database>(publicEnv.NEXT_PUBLIC_SUPABASE_URL, publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
