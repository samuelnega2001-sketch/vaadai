"use client";

import { CalendarPlus, Loader2, Receipt } from "lucide-react";
import { useActionState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { IconChip } from "@/components/ui/icon-chip";
import { Input } from "@/components/ui/input";
import type { ActionState } from "@/lib/action";

import { generateBilling } from "./actions";

export function GenerateBillingForm({ defaultMonth }: { defaultMonth: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(generateBilling, {});
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-3">
          <IconChip icon={CalendarPlus} tone="teal" /> הפקת חיובים חודשיים
        </CardTitle>
        <CardDescription>
          יוצר חיוב אחד לכל דירה לפי דמי הוועד. בטוח להריץ שוב: חיוב קיים לא ייווצר פעמיים. הגבייה האוטומטית רצה גם בתחילת כל חודש.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="flex flex-wrap items-center gap-2">
          <Input type="month" name="month" defaultValue={defaultMonth} className="w-44" aria-label="חודש" />
          <Button type="submit" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <Receipt />}
            הפקת חיובים
          </Button>
        </form>
        {state.error && <Alert variant="destructive" className="mt-3">{state.error}</Alert>}
        {state.ok && <Alert variant="success" className="mt-3">{state.message}</Alert>}
      </CardContent>
    </Card>
  );
}
