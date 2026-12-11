"use client";

import { useEffect } from "react";

import { createClient } from "@/lib/supabase/client";

/**
 * Completes sign-in when the user lands from the email link on any page
 * (Supabase may redirect to the Site URL root), then sends them to the app.
 */
export function AuthLinkHandler() {
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.includes("access_token") && !hash.includes("error_description")) return;
    const supabase = createClient();
    (async () => {
      // detectSessionInUrl parses the fragment and stores the session cookies.
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        window.location.replace("/login?error=link");
        return;
      }
      await supabase
        .from("profiles")
        .update({ privacy_consent_at: new Date().toISOString() })
        .eq("id", data.session.user.id)
        .is("privacy_consent_at", null);
      const next = sessionStorage.getItem("vaad_next");
      sessionStorage.removeItem("vaad_next");
      window.location.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
    })();
  }, []);
  return null;
}
