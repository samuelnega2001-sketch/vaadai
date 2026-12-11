"use client";

import { Plus } from "lucide-react";
import { useActionState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ActionState } from "@/lib/action";

import { addApartment } from "./actions";

export function AddApartmentForm() {
  const [state, action, pending] = useActionState<ActionState, FormData>(addApartment, {});
  return (
    <form action={action} className="flex flex-col gap-3 rounded-lg border p-3">
      <div className="text-sm font-medium">הוספת דירה</div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Input name="apartment_number" placeholder="מספר דירה" required aria-label="מספר דירה" />
        <Input name="floor" type="number" placeholder="קומה" aria-label="קומה" />
        <Input name="resident_name" placeholder="שם הדייר" aria-label="שם הדייר" />
        <Input name="resident_phone" placeholder="טלפון" dir="ltr" inputMode="tel" aria-label="טלפון" />
        <Input name="custom_monthly_fee" type="number" min={0} step="0.01" placeholder="דמי ועד מיוחדים" aria-label="דמי ועד מיוחדים" />
      </div>
      {state.error && <Alert variant="destructive">{state.error}</Alert>}
      {state.ok && <Alert variant="success">{state.message}</Alert>}
      <div>
        <Button type="submit" size="sm" disabled={pending}>
          <Plus /> הוספה
        </Button>
      </div>
    </form>
  );
}
