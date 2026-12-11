"use client";

import { Loader2, Plus, Save, Sparkles, Trash2, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { IconChip } from "@/components/ui/icon-chip";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { displayPhone } from "@/lib/phone";

import { saveResidents } from "./actions";

type Row = { apartment_number: string; floor: string; resident_name: string; resident_phone: string };

const EXAMPLE = `דירה 1 - משפחת כהן 050-1234567
דירה 2 קומה 1 דנה לוי 0529876543
3) יוסי אברהם, 054-5551234`;

export function ResidentsImport() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [saving, startSave] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function parse() {
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const res = await fetch("/api/ai/parse-residents", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "הפענוח נכשל");
      setRows(
        (body.residents as Array<Record<string, string | number | null>>).map((r) => ({
          apartment_number: String(r.apartment_number ?? ""),
          floor: r.floor == null ? "" : String(r.floor),
          resident_name: String(r.resident_name ?? ""),
          resident_phone: displayPhone((r.resident_phone as string | null) ?? null),
        })),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "הפענוח נכשל");
    } finally {
      setBusy(false);
    }
  }

  const update = (i: number, k: keyof Row, v: string) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  function save() {
    setError(null);
    const payload = rows
      .filter((r) => r.apartment_number.trim())
      .map((r) => ({
        apartment_number: r.apartment_number.trim(),
        floor: r.floor.trim() ? Number(r.floor) : null,
        resident_name: r.resident_name.trim() || null,
        resident_phone: r.resident_phone.trim() || null,
      }));
    startSave(async () => {
      const r = await saveResidents(JSON.stringify(payload));
      if (r.error) setError(r.error);
      else {
        setSuccess(r.message ?? "נשמר");
        setRows([]);
        setText("");
        router.refresh();
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-3">
          <IconChip icon={Users} tone="pink" /> רשימת דיירים
        </CardTitle>
        <CardDescription>
          הדביקו מוואטסאפ, אקסל או כל טקסט חופשי. הטלפונים משמשים לתזכורות רק אחרי שהדייר עצמו מאשר.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={EXAMPLE}
          rows={6}
          maxLength={20000}
          aria-label="רשימת דיירים"
        />
        <div className="flex flex-wrap gap-2">
          <Button onClick={parse} disabled={busy || text.trim().length < 3}>
            {busy ? <Loader2 className="animate-spin" /> : <Sparkles />}
            פענוח עם AI
          </Button>
          <Button
            variant="outline"
            onClick={() => setRows((r) => [...r, { apartment_number: "", floor: "", resident_name: "", resident_phone: "" }])}
          >
            <Plus /> הוספה ידנית
          </Button>
        </div>
        {error && <Alert variant="destructive">{error}</Alert>}
        {success && <Alert variant="success">{success}</Alert>}

        {rows.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-muted-foreground border-b">
                    <th className="py-2 text-start font-medium">דירה</th>
                    <th className="py-2 text-start font-medium">קומה</th>
                    <th className="py-2 text-start font-medium">שם</th>
                    <th className="py-2 text-start font-medium">טלפון</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i} className="border-b last:border-0">
                      <td className="py-1 pe-1"><Input value={r.apartment_number} onChange={(e) => update(i, "apartment_number", e.target.value)} className="w-20" aria-label="דירה" /></td>
                      <td className="py-1 pe-1"><Input value={r.floor} type="number" onChange={(e) => update(i, "floor", e.target.value)} className="w-20" aria-label="קומה" /></td>
                      <td className="py-1 pe-1"><Input value={r.resident_name} onChange={(e) => update(i, "resident_name", e.target.value)} aria-label="שם" /></td>
                      <td className="py-1 pe-1"><Input value={r.resident_phone} dir="ltr" onChange={(e) => update(i, "resident_phone", e.target.value)} aria-label="טלפון" /></td>
                      <td className="py-1">
                        <Button variant="ghost" size="icon" aria-label="מחיקת שורה" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
                          <Trash2 />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <Button onClick={save} disabled={saving}>
                {saving ? <Loader2 className="animate-spin" /> : <Save />}
                שמירת {rows.length} דירות
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
