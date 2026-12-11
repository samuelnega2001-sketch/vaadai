"use client";

import { Building2, Loader2, Mail } from "lucide-react";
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

const emailSchema = z.email();
const codeSchema = z.string().regex(/^[0-9]{6,8}$/);

function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));

  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [code, setCode] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(params.get("error") ? "הקישור פג תוקף. נסו שוב." : null);

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!emailSchema.safeParse(email).success) return setError("כתובת אימייל לא תקינה.");
    if (!accepted) return setError("יש לאשר את תנאי השימוש ומדיניות הפרטיות.");
    setBusy(true);
    const supabase = createClient();
    const redirect = new URL("/auth/callback", window.location.origin);
    redirect.searchParams.set("next", next);
    redirect.searchParams.set("consent", "1");
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: true,
        emailRedirectTo: redirect.toString(),
        data: fullName.trim() ? { full_name: fullName.trim().slice(0, 120) } : undefined,
      },
    });
    setBusy(false);
    if (error) {
      return setError(
        error.status === 429 ? "נשלחו יותר מדי בקשות. נסו שוב בעוד דקה." : "שליחת הקוד נכשלה. נסו שוב.",
      );
    }
    setStep("code");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!codeSchema.safeParse(code).success) return setError("הקוד צריך להכיל 6 ספרות.");
    setBusy(true);
    const supabase = createClient();
    const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });
    if (error || !data.user) {
      setBusy(false);
      return setError("הקוד שגוי או שפג תוקפו.");
    }
    // Record explicit privacy consent (Privacy Protection Law, Amendment 13).
    await supabase
      .from("profiles")
      .update({ privacy_consent_at: new Date().toISOString(), ...(fullName.trim() ? { full_name: fullName.trim() } : {}) })
      .eq("id", data.user.id);
    router.replace(next);
    router.refresh();
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="text-center">
        <div className="bg-primary text-primary-foreground mx-auto mb-2 flex size-12 items-center justify-center rounded-xl">
          <Building2 className="size-6" aria-hidden />
        </div>
        <CardTitle className="text-2xl">כניסה ל-VaadAI</CardTitle>
        <CardDescription>
          {step === "email" ? "נשלח אליך קישור כניסה במייל. אין צורך בסיסמה." : `שלחנו קישור כניסה ל-${email}`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {error && (
          <Alert variant="destructive" className="mb-4">
            {error}
          </Alert>
        )}
        {step === "email" ? (
          <form onSubmit={sendCode} className="flex flex-col gap-4" noValidate>
            <div className="flex flex-col gap-2">
              <Label htmlFor="name">שם מלא (לא חובה)</Label>
              <Input id="name" autoComplete="name" value={fullName} maxLength={120} onChange={(e) => setFullName(e.target.value)} />
            </div>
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
            <label className="flex items-start gap-2 text-sm leading-relaxed">
              <input
                type="checkbox"
                className="mt-1 size-4 shrink-0"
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
              {busy ? <Loader2 className="animate-spin" /> : <Mail />}
              שלחו לי קישור כניסה
            </Button>
          </form>
        ) : (
          <form onSubmit={verify} className="flex flex-col gap-4" noValidate>
            <div className="flex flex-col gap-2">
              <Label htmlFor="code">פתחו את הקישור שבמייל, או הזינו כאן את הקוד אם קיבלתם</Label>
              <Input
                id="code"
                dir="ltr"
                inputMode="numeric"
                autoComplete="one-time-code"
                className="text-center text-lg tracking-[0.5em]"
                maxLength={8}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              />
              <p className="text-muted-foreground text-xs">יש לפתוח את הקישור באותו דפדפן.</p>
            </div>
            <Button type="submit" size="lg" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}
              כניסה
            </Button>
            <Button type="button" variant="ghost" onClick={() => setStep("email")}>
              שינוי כתובת אימייל
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
