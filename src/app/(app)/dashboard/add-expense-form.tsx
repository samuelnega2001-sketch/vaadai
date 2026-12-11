"use client";

import { Loader2, Plus, ReceiptText, Sparkles } from "lucide-react";
import { useActionState, useRef, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { IconChip } from "@/components/ui/icon-chip";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import type { ActionState } from "@/lib/action";
import { expenseCategories } from "@/lib/format";

import { addExpense } from "./actions";

type Fields = { vendor_name: string; amount: string; expense_date: string; category: string; description: string };

export function AddExpenseForm({ today }: { today: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const r = await addExpense(prev, fd);
    if (r.ok) {
      setFields({ vendor_name: "", amount: "", expense_date: today, category: "other", description: "" });
      setAiParsed(false);
      if (fileRef.current) fileRef.current.value = "";
    }
    return r;
  }, {});
  const [fields, setFields] = useState<Fields>({
    vendor_name: "",
    amount: "",
    expense_date: today,
    category: "other",
    description: "",
  });
  const [aiParsed, setAiParsed] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setFields((f) => ({ ...f, [k]: e.target.value }));

  async function parseWithAi() {
    const file = fileRef.current?.files?.[0];
    setAiError(null);
    if (!file) return setAiError("בחרו קודם צילום של הקבלה.");
    setAiBusy(true);
    try {
      const fd = new FormData();
      fd.set("file", file);
      const res = await fetch("/api/ai/parse-receipt", { method: "POST", body: fd });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "פענוח נכשל");
      setFields((f) => ({
        vendor_name: body.vendor_name ?? f.vendor_name,
        amount: body.amount ? String(body.amount) : f.amount,
        expense_date: body.expense_date ?? f.expense_date,
        category: body.category ?? f.category,
        description: body.description ?? f.description,
      }));
      setAiParsed(true);
    } catch (e) {
      setAiError(e instanceof Error ? e.message : "פענוח נכשל");
    } finally {
      setAiBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-3">
          <IconChip icon={ReceiptText} tone="sky" /> הוספת הוצאה
        </CardTitle>
        <CardDescription>צלמו את הקבלה, ה-AI ימלא את הפרטים. בדקו לפני שמירה.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="receipt">קבלה (תמונה או PDF, עד 10MB)</Label>
            <div className="flex flex-wrap gap-2">
              <Input
                ref={fileRef}
                id="receipt"
                name="receipt"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
                capture="environment"
                className="flex-1"
              />
              <Button type="button" variant="secondary" onClick={parseWithAi} disabled={aiBusy}>
                {aiBusy ? <Loader2 className="animate-spin" /> : <Sparkles />}
                פענוח עם AI
              </Button>
            </div>
            {aiError && <Alert variant="destructive">{aiError}</Alert>}
            {aiParsed && <Alert variant="success">הפרטים מולאו אוטומטית. אנא ודאו שהם נכונים.</Alert>}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="vendor_name">ספק</Label>
            <Input id="vendor_name" name="vendor_name" required maxLength={160} value={fields.vendor_name} onChange={set("vendor_name")} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="amount">סכום (₪)</Label>
            <Input id="amount" name="amount" type="number" min="0.01" step="0.01" required value={fields.amount} onChange={set("amount")} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="expense_date">תאריך</Label>
            <Input id="expense_date" name="expense_date" type="date" required value={fields.expense_date} onChange={set("expense_date")} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="category">קטגוריה</Label>
            <NativeSelect id="category" name="category" value={fields.category} onChange={set("category")}>
              {Object.entries(expenseCategories).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="description">תיאור</Label>
            <Input id="description" name="description" maxLength={2000} value={fields.description} onChange={set("description")} />
          </div>
          <input type="hidden" name="is_ai_parsed" value={aiParsed ? "true" : "false"} />
          {state.error && <Alert variant="destructive" className="sm:col-span-2">{state.error}</Alert>}
          {state.ok && <Alert variant="success" className="sm:col-span-2">{state.message}</Alert>}
          <div className="sm:col-span-2">
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <Plus />}
              שמירת הוצאה
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
