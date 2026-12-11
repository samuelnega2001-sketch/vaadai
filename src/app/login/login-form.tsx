"use client";

import { Building2, Eye, EyeOff, Loader2, LogIn, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { z } from "zod";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";
import { createEmailLinkClient } from "@/lib/supabase/email-link-client";

const emailSchema = z.email();

/** At least 8 chars, with a letter and a digit. */
const passwordSchema = z
  .string()
  .min(8, "הסיסמה צריכה להכיל לפחות 8 תווים.")
  .max(72, "הסיסמה ארוכה מדי.")
  .regex(/[A-Za-z֐-׿]/, "הסיסמה צריכה להכיל לפחות אות אחת.")
  .regex(/[0-9]/, "הסיסמה צריכה להכיל לפחות ספרה אחת.");

function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

function authErrorMessage(err: { message?: string; status?: number; code?: string }): string {
  const msg = (err.message ?? "").toLowerCase();
  if (err.code === "invalid_credentials" || msg.includes("invalid login"))
    return "האימייל או הסיסמה שגויים.";
  if (err.code === "user_already_exists" || msg.includes("already registered"))
    return "כבר קיים חשבון עם האימייל הזה. עברו ל\"כניסה\".";
  if (err.code === "email_not_confirmed" || msg.includes("not confirmed"))
    return "החשבון עדיין לא אושר. נסו שוב בעוד רגע.";
  if (err.code === "weak_password") return "הסיסמה חלשה מדי. בחרו סיסמה ארוכה יותר.";
  if (err.code === "over_email_send_rate_limit")
    return "הגענו למגבלת המיילים של השרת. נסו שוב מאוחר יותר.";
  if (err.status === 429) return "יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.";
  return "הפעולה נכשלה. נסו שוב.";
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    params.get("error") ? "הכניסה נכשלה. נסו שוב." : null,
  );
  const [info, setInfo] = useState<string | null>(null);

  async function finish(userId: string) {
    const supabase = createClient();
    // Record explicit privacy consent (Privacy Protection Law, Amendment 13).
    await supabase
      .from("profiles")
      .update({
        privacy_consent_at: new Date().toISOString(),
        ...(fullName.trim() ? { full_name: fullName.trim().slice(0, 120) } : {}),
      })
      .eq("id", userId);
    router.replace(next);
    router.refresh();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!emailSchema.safeParse(email).success) return setError("כתובת אימייל לא תקינה.");
    if (mode === "signup") {
      const pw = passwordSchema.safeParse(password);
      if (!pw.success) return setError(pw.error.issues[0]?.message ?? "סיסמה לא תקינה.");
    } else if (!password) {
      return setError("נא להזין סיסמה.");
    }
    if (!accepted) return setError("יש לאשר את תנאי השימוש ומדיניות הפרטיות.");

    setBusy(true);
    const supabase = createClient();
    if (mode === "signin") {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error || !data.user) {
        setBusy(false);
        return setError(authErrorMessage(error ?? {}));
      }
      return finish(data.user.id);
    }

    const { data, error } = await createEmailLinkClient().auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/login`,
        data: fullName.trim() ? { full_name: fullName.trim().slice(0, 120) } : undefined,
      },
    });
    if (error) {
      setBusy(false);
      return setError(authErrorMessage(error));
    }
    if (data.session && data.user) {
      await supabase.auth.setSession(data.session);
      return finish(data.user.id);
    }
    // Supabase hides existing accounts: no identities means the email is
    // already registered. Send a "choose a password" email instead.
    if (data.user && (data.user.identities ?? []).length === 0) {
      setBusy(false);
      return sendPasswordEmail(true);
    }
    // Email confirmation is on: one confirmation email, then password-only sign-in.
    setBusy(false);
    setInfo(
      `שלחנו מייל אישור ל-${email}. לחצו פעם אחת על הקישור שבו במחשב הזה. מאז נכנסים רק עם אימייל וסיסמה.`,
    );
  }

  async function sendPasswordEmail(existingAccount = false) {
    setError(null);
    setInfo(null);
    if (!emailSchema.safeParse(email).success) return setError("כתבו קודם את האימייל שלכם.");
    setBusy(true);
    const { error } = await createEmailLinkClient().auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login?next=/reset-password`,
    });
    setBusy(false);
    if (error) return setError(authErrorMessage(error));
    setMode("signin");
    setInfo(
      `${existingAccount ? "כבר יש לך חשבון עם האימייל הזה. " : ""}שלחנו מייל ל-${email}. לחצו על הקישור שבו במחשב הזה כדי לבחור סיסמה, ומאז נכנסים רק עם אימייל וסיסמה.`,
    );
  }

  const isSignup = mode === "signup";

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="text-center">
        <div className="bg-brand shadow-glow mx-auto mb-2 flex size-14 items-center justify-center rounded-2xl">
          <Building2 className="size-6" aria-hidden />
        </div>
        <CardTitle className="text-2xl">{isSignup ? "הרשמה להועדשלי" : "כניסה להועדשלי"}</CardTitle>
        <CardDescription>
          {isSignup ? "פותחים חשבון עם אימייל וסיסמה." : "נכנסים עם אימייל וסיסמה."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="bg-secondary mb-4 grid grid-cols-2 gap-1 rounded-2xl p-1" role="tablist">
          {(["signin", "signup"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => {
                setMode(m);
                setError(null);
                setInfo(null);
              }}
              className={`min-h-11 rounded-xl text-sm font-semibold transition ${
                mode === m ? "bg-card text-secondary-foreground shadow-soft" : "text-muted-foreground"
              }`}
            >
              {m === "signin" ? "כניסה" : "הרשמה"}
            </button>
          ))}
        </div>

        {error && (
          <Alert variant="destructive" className="mb-4">
            {error}
          </Alert>
        )}
        {info && !error && (
          <Alert variant="success" className="mb-4">
            {info}
          </Alert>
        )}

        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          {isSignup && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="name">שם מלא (לא חובה)</Label>
              <Input
                id="name"
                autoComplete="name"
                value={fullName}
                maxLength={120}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
          )}
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">אימייל</Label>
            <Input
              id="email"
              type="email"
              dir="ltr"
              inputMode="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value.trim())}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="password">סיסמה</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                dir="ltr"
                autoComplete={isSignup ? "new-password" : "current-password"}
                required
                maxLength={72}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pe-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                className="text-muted-foreground absolute inset-y-0 end-0 flex items-center px-3"
                aria-label={showPassword ? "הסתרת הסיסמה" : "הצגת הסיסמה"}
              >
                {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            {isSignup && (
              <p className="text-muted-foreground text-xs">לפחות 8 תווים, עם אות אחת וספרה אחת.</p>
            )}
          </div>
          <label className="flex items-start gap-2 text-sm leading-relaxed">
            <input
              type="checkbox"
              className="accent-primary mt-0.5 size-5 shrink-0"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
              required
            />
            <span>
              קראתי ואני מסכים/ה ל
              <Link href="/legal/terms" className="text-primary underline" target="_blank">
                תנאי השימוש
              </Link>{" "}
              ול
              <Link href="/legal/privacy" className="text-primary underline" target="_blank">
                מדיניות הפרטיות
              </Link>
              , כולל עיבוד המידע לצורך ניהול ועד הבית.
            </span>
          </label>
          <Button type="submit" size="lg" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : isSignup ? <UserPlus /> : <LogIn />}
            {isSignup ? "יצירת חשבון" : "כניסה"}
          </Button>
          {!isSignup && (
            <Button type="button" variant="ghost" disabled={busy} onClick={() => void sendPasswordEmail()}>
              שכחתי סיסמה / אין לי סיסמה עדיין
            </Button>
          )}
        </form>
        {process.env.NODE_ENV !== "production" && (
          <a href="/demo" className="text-primary mt-4 block text-center text-sm underline">
            צפייה באפליקציה עם נתוני דוגמה, בלי כניסה
          </a>
        )}
      </CardContent>
    </Card>
  );
}
