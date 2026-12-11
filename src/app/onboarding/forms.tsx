"use client";

import { Building2, KeyRound, Loader2 } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { IconChip } from "@/components/ui/icon-chip";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionState } from "@/lib/action";

import { createBuilding, joinWithCode } from "./actions";

function Field({ id, label, ...props }: { id: string; label: string } & React.ComponentProps<"input">) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={id} {...props} />
    </div>
  );
}

export function CreateBuildingForm() {
  const [state, action, pending] = useActionState<ActionState, FormData>(createBuilding, {});
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-3">
          <IconChip icon={Building2} tone="violet" /> הקמת בניין חדש
        </CardTitle>
        <CardDescription>את/ה תוגדר/י כיו״ר הוועד.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field id="name" label="שם הבניין" placeholder="למשל: הרצל 12" required maxLength={120} />
          </div>
          <Field id="address" label="כתובת" required maxLength={200} />
          <Field id="city" label="עיר" required maxLength={80} />
          <Field id="total_apartments" label="מספר דירות" type="number" min={1} max={2000} required />
          <Field id="monthly_fee_default" label="דמי ועד חודשיים (₪)" type="number" min={0} step="0.01" defaultValue={0} required />
          <Field id="apartment_number" label="מספר הדירה שלך" required maxLength={20} />
          <label className="flex items-start gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="accept_terms" className="mt-1 size-4" required />
            <span>
              אני מאשר/ת את{" "}
              <Link href="/legal/terms" target="_blank" className="text-primary underline">
                תנאי השימוש
              </Link>{" "}
              ואת{" "}
              <Link href="/legal/privacy" target="_blank" className="text-primary underline">
                מדיניות הפרטיות
              </Link>{" "}
              בשם ועד הבית.
            </span>
          </label>
          {state.error && <Alert variant="destructive" className="sm:col-span-2">{state.error}</Alert>}
          <div className="sm:col-span-2">
            <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto">
              {pending && <Loader2 className="animate-spin" />}
              הקמת הבניין
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function JoinForm() {
  const [state, action, pending] = useActionState<ActionState, FormData>(joinWithCode, {});
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-3">
          <IconChip icon={KeyRound} tone="teal" /> הצטרפות לבניין
        </CardTitle>
        <CardDescription>קוד ההזמנה מופיע אצל הוועד ליד מספר הדירה שלך.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="flex flex-col gap-4">
          <Field id="code" label="קוד הזמנה" dir="ltr" autoComplete="off" required maxLength={24} className="font-mono uppercase" />
          {state.error && <Alert variant="destructive">{state.error}</Alert>}
          <Button type="submit" variant="secondary" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            הצטרפות
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
