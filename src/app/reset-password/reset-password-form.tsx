"use client";

import { KeyRound, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { z } from "zod";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";

const passwordSchema = z
  .string()
  .min(8, "הסיסמה צריכה להכיל לפחות 8 תווים.")
  .max(72, "הסיסמה ארוכה מדי.")
  .regex(/[A-Za-z֐-׿]/, "הסיסמה צריכה להכיל לפחות אות אחת.")
  .regex(/[0-9]/, "הסיסמה צריכה להכיל לפחות ספרה אחת.");

export function ResetPasswordForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const pw = passwordSchema.safeParse(password);
    if (!pw.success) return setError(pw.error.issues[0]?.message ?? "סיסמה לא תקינה.");
    if (password !== confirm) return setError("הסיסמאות לא זהות.");
    setBusy(true);
    const { error } = await createClient().auth.updateUser({ password });
    setBusy(false);
    if (error) {
      return setError(
        error.code === "same_password" ? "זו הסיסמה הקיימת. בחרו סיסמה אחרת." : "שמירת הסיסמה נכשלה. נסו שוב.",
      );
    }
    router.replace("/dashboard");
    router.refresh();
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="text-center">
        <div className="bg-primary text-primary-foreground mx-auto mb-2 flex size-12 items-center justify-center rounded-xl">
          <KeyRound className="size-6" aria-hidden />
        </div>
        <CardTitle className="text-2xl">בחירת סיסמה</CardTitle>
        <CardDescription>מעכשיו נכנסים עם האימייל והסיסמה הזו.</CardDescription>
      </CardHeader>
      <CardContent>
        {error && (
          <Alert variant="destructive" className="mb-4">
            {error}
          </Alert>
        )}
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-2">
            <Label htmlFor="password">סיסמה חדשה</Label>
            <Input
              id="password"
              type="password"
              dir="ltr"
              autoComplete="new-password"
              maxLength={72}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <p className="text-muted-foreground text-xs">לפחות 8 תווים, עם אות אחת וספרה אחת.</p>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="confirm">שוב את אותה סיסמה</Label>
            <Input
              id="confirm"
              type="password"
              dir="ltr"
              autoComplete="new-password"
              maxLength={72}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
          <Button type="submit" size="lg" disabled={busy}>
            {busy && <Loader2 className="animate-spin" />}
            שמירה וכניסה
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
