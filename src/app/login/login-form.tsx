"use client";

import { Building2, Loader2, Mail } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";
import { createOtpClient } from "@/lib/supabase/otp-client";

const emailSchema = z.email();
/** Supabase email OTP length is 6 by default (configurable up to 10). */
const CODE_LENGTH = 6;
const RESEND_SECONDS = 60;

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
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(
    params.get("error") ? "הקישור לא תקין או שפג תוקפו. שלחו מייל חדש." : null,
  );
  const [info, setInfo] = useState<string | null>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const verifying = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  useEffect(() => {
    if (step === "code") codeRef.current?.focus();
  }, [step]);

  async function requestCode(): Promise<boolean> {
    setBusy(true);
    const { error } = await createOtpClient().auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: true,
        emailRedirectTo: `${window.location.origin}/login`,
        data: fullName.trim() ? { full_name: fullName.trim().slice(0, 120) } : undefined,
      },
    });
    setBusy(false);
    if (error) {
      setError(
        error.status === 429 ? "נשלחו יותר מדי בקשות. נסו שוב בעוד דקה." : "שליחת הקוד נכשלה. נסו שוב.",
      );
      return false;
    }
    setCooldown(RESEND_SECONDS);
    return true;
  }

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!emailSchema.safeParse(email).success) return setError("כתובת אימייל לא תקינה.");
    if (!accepted) return setError("יש לאשר את תנאי השימוש ומדיניות הפרטיות.");
    sessionStorage.setItem("vaad_next", next);
    if (await requestCode()) setStep("code");
  }

  async function verify(token: string) {
    if (verifying.current) return;
    if (!/^[0-9]{6,10}$/.test(token)) return setError(`הקוד צריך להכיל ${CODE_LENGTH} ספרות.`);
    verifying.current = true;
    setError(null);
    setBusy(true);
    const supabase = createClient();
    const { data, error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
    if (error || !data.user) {
      verifying.current = false;
      setBusy(false);
      setCode("");
      codeRef.current?.focus();
      return setError("הקוד שגוי או שפג תוקפו. נסו שוב או בקשו קוד חדש.");
    }
    // Record explicit privacy consent (Privacy Protection Law, Amendment 13).
    await supabase
      .from("profiles")
      .update({
        privacy_consent_at: new Date().toISOString(),
        ...(fullName.trim() ? { full_name: fullName.trim() } : {}),
      })
      .eq("id", data.user.id);
    router.replace(next);
    router.refresh();
  }

  function onCodeChange(value: string) {
    const digits = value.replace(/\D/g, "").slice(0, 10);
    setCode(digits);
    setError(null);
    // Auto-submit as soon as the full code is typed or pasted.
    if (digits.length === CODE_LENGTH) void verify(digits);
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="text-center">
        <div className="bg-primary text-primary-foreground mx-auto mb-2 flex size-12 items-center justify-center rounded-xl">
          <Building2 className="size-6" aria-hidden />
        </div>
        <CardTitle className="text-2xl">כניסה להועדשלי</CardTitle>
        <CardDescription>
          {step === "email"
            ? "נשלח אליך מייל כניסה. אין צורך בסיסמה."
            : `שלחנו מייל ל-${email}. לחצו על הקישור שבו, או הדביקו כאן את הקוד אם יש.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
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
        {step === "email" ? (
          <form onSubmit={sendCode} className="flex flex-col gap-4" noValidate>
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
              שלחו לי מייל כניסה
            </Button>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void verify(code);
            }}
            className="flex flex-col gap-4"
            noValidate
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="code">קוד מהמייל (אם קיבלתם קוד)</Label>
              <Input
                ref={codeRef}
                id="code"
                dir="ltr"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder={"•".repeat(CODE_LENGTH)}
                className="h-14 text-center font-mono text-2xl tracking-[0.5em]"
                maxLength={10}
                value={code}
                disabled={busy}
                onChange={(e) => onCodeChange(e.target.value)}
              />
              <p className="text-muted-foreground text-xs">הכניסה מתבצעת אוטומטית כשהקוד מלא.</p>
            </div>
            <Button type="submit" size="lg" disabled={busy || code.length < CODE_LENGTH}>
              {busy && <Loader2 className="animate-spin" />}
              כניסה
            </Button>
            <div className="flex flex-wrap justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setStep("email");
                  setCode("");
                  setError(null);
                  setInfo(null);
                }}
              >
                שינוי אימייל
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={busy || cooldown > 0}
                onClick={async () => {
                  setError(null);
                  if (await requestCode()) setInfo("נשלח מייל חדש.");
                }}
              >
                {cooldown > 0 ? `שליחה חוזרת בעוד ${cooldown} שניות` : "שליחה חוזרת"}
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
