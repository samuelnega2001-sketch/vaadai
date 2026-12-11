"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useEffect } from "react";

import type { Database } from "@/lib/database.types";
import { publicEnv } from "@/lib/env";

function safeNext(raw: string | null) {
  return raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : "/dashboard";
}

/**
 * Completes sign-in when the user lands from the email link on any page
 * (Supabase may fall back to the Site URL), then sends them into the app.
 */
export function AuthLinkHandler() {
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search);
    const accessToken = hash.get("access_token");
    const refreshToken = hash.get("refresh_token");
    const code = query.get("code");
    if (!(accessToken && refreshToken) && !code && !hash.get("error_description")) return;

    const supabase = createBrowserClient<Database>(
      publicEnv.NEXT_PUBLIC_SUPABASE_URL,
      publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      { isSingleton: false, auth: { detectSessionInUrl: false } },
    );

    (async () => {
      let userId: string | undefined;
      if (accessToken && refreshToken) {
        const { data } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
        userId = data.user?.id;
      } else if (code) {
        const { data } = await supabase.auth.exchangeCodeForSession(code);
        userId = data.user?.id;
      }
      if (!userId) {
        window.location.replace("/login?error=link");
        return;
      }
      await supabase
        .from("profiles")
        .update({ privacy_consent_at: new Date().toISOString() })
        .eq("id", userId)
        .is("privacy_consent_at", null);
      // A recovery link always goes to the "choose a password" page.
      const isRecovery = hash.get("type") === "recovery";
      const next = isRecovery
        ? "/reset-password"
        : safeNext(query.get("next") ?? sessionStorage.getItem("vaad_next"));
      sessionStorage.removeItem("vaad_next");
      window.location.replace(next);
    })();
  }, []);
  return null;
}
