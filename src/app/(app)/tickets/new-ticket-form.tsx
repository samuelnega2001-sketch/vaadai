"use client";

import { Loader2, Megaphone, Plus } from "lucide-react";
import { useActionState, useRef } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { IconChip } from "@/components/ui/icon-chip";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { ActionState } from "@/lib/action";

import { createTicket } from "./actions";

export function NewTicketForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const r = await createTicket(prev, fd);
    if (r.ok) formRef.current?.reset();
    return r;
  }, {});
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-3">
          <IconChip icon={Megaphone} tone="pink" /> דיווח על תקלה
        </CardTitle>
        <CardDescription>ה-AI מסווג את התקלה ומעריך דחיפות, והוועד מקבל אותה מיד.</CardDescription>
      </CardHeader>
      <CardContent>
        <form ref={formRef} action={action} className="grid gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="title">מה קרה?</Label>
            <Input id="title" name="title" required minLength={3} maxLength={160} placeholder="למשל: נזילה בחדר המדרגות בקומה 2" />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="urgency">דחיפות</Label>
            <NativeSelect id="urgency" name="urgency" defaultValue="auto">
              <option value="auto">אוטומטי (AI)</option>
              <option value="low">נמוכה</option>
              <option value="medium">בינונית</option>
              <option value="high">גבוהה</option>
              <option value="critical">דחופה מאוד</option>
            </NativeSelect>
          </div>
          <div className="flex flex-col gap-2 sm:col-span-3">
            <Label htmlFor="description">פרטים</Label>
            <Textarea id="description" name="description" maxLength={4000} rows={3} />
          </div>
          {state.error && <Alert variant="destructive" className="sm:col-span-3">{state.error}</Alert>}
          {state.ok && <Alert variant="success" className="sm:col-span-3">{state.message}</Alert>}
          <div className="sm:col-span-3">
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <Plus />}
              פתיחת קריאה
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
