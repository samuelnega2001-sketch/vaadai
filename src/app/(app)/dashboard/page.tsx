import { Building2, FileText, MessageCircle, Receipt, TrendingDown, TrendingUp, Users, Wallet } from "lucide-react";
import Link from "next/link";
import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { IconChip } from "@/components/ui/icon-chip";
import type { Apartment, Expense } from "@/lib/database.types";
import { expenseCategories, formatDate, formatILS, roleLabel } from "@/lib/format";
import { displayPhone } from "@/lib/phone";
import { requireMembership } from "@/lib/session";

import { setWhatsAppConsent } from "./actions";
import { AddApartmentForm } from "./add-apartment-form";
import { AddExpenseForm } from "./add-expense-form";

export const metadata: Metadata = { title: "קופה ושקיפות | הועדשלי" };

export default async function DashboardPage() {
  const s = await requireMembership();
  const b = s.current.building;

  const monthStart = new Date();
  monthStart.setDate(1);
  const monthStartIso = monthStart.toISOString().slice(0, 10);

  const [{ data: expensesData }, { data: building }, apartmentsRes] = await Promise.all([
    s.supabase
      .from("expenses")
      .select("*")
      .eq("building_id", b.id)
      .order("expense_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(50),
    s.supabase.from("buildings").select("current_balance").eq("id", b.id).single(),
    s.isStaff
      ? s.supabase.from("apartments").select("*").eq("building_id", b.id).order("apartment_number")
      : Promise.resolve({ data: [] as Apartment[] }),
  ]);
  const expenses = (expensesData ?? []) as Expense[];
  const apartments = (apartmentsRes.data ?? []) as Apartment[];
  const balance = Number(building?.current_balance ?? b.current_balance);
  const monthExpenses = expenses
    .filter((e) => e.expense_date >= monthStartIso)
    .reduce((sum, e) => sum + Number(e.amount), 0);

  // Receipts live in a private bucket: short-lived signed URLs only.
  const paths = expenses.map((e) => e.receipt_image_url).filter((p): p is string => Boolean(p));
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data } = await s.supabase.storage.from("receipts").createSignedUrls(paths, 600);
    data?.forEach((d) => d.signedUrl && d.path && signed.set(d.path, d.signedUrl));
  }

  const myApartments = s.memberships.filter((m) => m.building_id === b.id);

  return (
    <>
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="bg-brand shadow-glow relative overflow-hidden rounded-3xl p-5 sm:col-span-2 sm:p-6">
          <div aria-hidden className="absolute -top-16 -start-16 size-48 rounded-full bg-white/10" />
          <div aria-hidden className="absolute -bottom-20 end-10 size-40 rounded-full bg-white/10" />
          <div className="relative flex flex-col gap-4">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Wallet className="size-4" aria-hidden /> יתרת קופת הבניין
            </div>
            <div className="text-4xl font-extrabold tracking-tight tabular-nums sm:text-5xl">
              {balance < 0 && <span className="sr-only">יתרה שלילית: </span>}
              {formatILS(balance)}
            </div>
            {balance < 0 && (
              <span className="w-fit rounded-full bg-white px-3 py-1 text-xs font-bold text-red-700">הקופה במינוס</span>
            )}
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div className="rounded-2xl bg-white/15 p-3">
                <div className="flex items-center gap-1 text-xs">
                  <TrendingDown className="size-4" aria-hidden /> הוצאות החודש
                </div>
                <div className="mt-1 text-base font-bold tabular-nums">{formatILS(monthExpenses)}</div>
              </div>
              <div className="rounded-2xl bg-white/15 p-3">
                <div className="flex items-center gap-1 text-xs">
                  <TrendingUp className="size-4" aria-hidden /> דמי ועד חודשיים
                </div>
                <div className="mt-1 text-base font-bold tabular-nums">{formatILS(b.monthly_fee_default)}</div>
              </div>
            </div>
          </div>
        </div>
        <Card>
          <CardHeader className="flex items-center gap-3">
            <IconChip icon={Building2} tone="sky" />
            <div className="flex flex-col gap-1">
              <CardTitle>{b.name}</CardTitle>
              <CardDescription>{b.address}, {b.city}</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2 text-sm">
            <Badge variant="info">{b.total_apartments} דירות</Badge>
            <Badge variant="secondary">התפקיד שלך: {roleLabel[s.current.role]}</Badge>
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-3">
            <IconChip icon={MessageCircle} tone="teal" /> תזכורות בוואטסאפ
          </CardTitle>
          <CardDescription>
            נשלח לך תזכורות תשלום ועדכונים רק אם תאשר/י זאת במפורש. אפשר להסיר בכל רגע כאן או בהשבת &quot;הסר&quot; להודעה.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {myApartments.map((a) => (
            <form key={a.id} action={setWhatsAppConsent} className="flex flex-wrap items-center gap-3">
              <input type="hidden" name="apartment_id" value={a.id} />
              <input type="hidden" name="opt_in" value={a.whatsapp_opt_in ? "false" : "true"} />
              <span className="text-sm">דירה {a.apartment_number}:</span>
              {a.whatsapp_opt_in ? (
                <Badge variant="success">מאושר מ-{a.whatsapp_consent_at ? formatDate(a.whatsapp_consent_at) : ""}</Badge>
              ) : (
                <Badge variant="secondary">לא מאושר</Badge>
              )}
              {!a.resident_phone && !a.whatsapp_opt_in && (
                <span className="text-muted-foreground text-xs">יש לבקש מהוועד לעדכן מספר טלפון</span>
              )}
              <Button size="sm" variant={a.whatsapp_opt_in ? "outline" : "default"} type="submit">
                {a.whatsapp_opt_in ? "הסר אותי" : "אני מאשר/ת קבלת הודעות"}
              </Button>
            </form>
          ))}
        </CardContent>
      </Card>

      {s.isStaff && <AddExpenseForm today={new Date().toISOString().slice(0, 10)} />}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-3">
            <IconChip icon={Receipt} tone="violet" /> הוצאות הבניין
          </CardTitle>
          <CardDescription>שקיפות מלאה: כל הוצאה עם קבלה, גלויה לכל הדיירים.</CardDescription>
        </CardHeader>
        <CardContent>
          {expenses.length === 0 ? (
            <p className="text-muted-foreground py-6 text-center text-sm">עדיין לא נרשמו הוצאות.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {expenses.map((e) => (
                <li key={e.id} className="bg-muted/60 flex items-center justify-between gap-3 rounded-2xl p-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
                      <span className="truncate">{e.vendor_name}</span>
                      <Badge variant="outline">{expenseCategories[e.category] ?? e.category}</Badge>
                      {e.is_ai_parsed && <Badge variant="secondary">פוענח ב-AI</Badge>}
                    </div>
                    <div className="text-muted-foreground truncate text-xs">
                      {formatDate(e.expense_date)}
                      {e.description ? ` · ${e.description}` : ""}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    {e.receipt_image_url && signed.get(e.receipt_image_url) && (
                      <a
                        href={signed.get(e.receipt_image_url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary flex min-h-11 items-center gap-1 text-sm font-semibold underline underline-offset-4"
                      >
                        <FileText className="size-4" aria-hidden /> קבלה
                      </a>
                    )}
                    <span className="text-base font-bold tabular-nums">{formatILS(e.amount)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {s.isStaff && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-3">
              <IconChip icon={Users} tone="pink" /> דירות ודיירים
            </CardTitle>
            <CardDescription>
              לכל דירה שעוד לא הצטרפה יש קוד הזמנה חד-פעמי. שלחו אותו לדייר, והוא יזין אותו בכניסה הראשונה.{" "}
              <Link href="/onboarding?step=residents" className="text-primary underline">
                ייבוא רשימת דיירים עם AI
              </Link>
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <ul className="flex flex-col gap-2 sm:hidden">
              {apartments.map((a) => (
                <li key={a.id} className="bg-muted/60 flex items-center gap-3 rounded-2xl p-3">
                  <span className="bg-secondary text-secondary-foreground flex size-11 shrink-0 items-center justify-center rounded-xl text-base font-bold">
                    {a.apartment_number}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{a.resident_name ?? "ללא שם"}</div>
                    <div className="text-muted-foreground flex flex-wrap gap-x-2 text-xs">
                      <span dir="ltr">{displayPhone(a.resident_phone)}</span>
                      <span>{roleLabel[a.role]}</span>
                    </div>
                  </div>
                  {a.resident_id ? (
                    <Badge variant="success">מחובר</Badge>
                  ) : (
                    <code className="bg-card rounded-lg border px-2 py-1 text-xs" dir="ltr" aria-label="קוד הזמנה">
                      {a.invite_code}
                    </code>
                  )}
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full text-sm">
                <thead className="text-muted-foreground text-start">
                  <tr className="border-b">
                    <th className="py-2 text-start font-medium">דירה</th>
                    <th className="py-2 text-start font-medium">דייר</th>
                    <th className="py-2 text-start font-medium">טלפון</th>
                    <th className="py-2 text-start font-medium">תפקיד</th>
                    <th className="py-2 text-start font-medium">סטטוס / קוד הזמנה</th>
                  </tr>
                </thead>
                <tbody>
                  {apartments.map((a) => (
                    <tr key={a.id} className="border-b last:border-0">
                      <td className="py-2">{a.apartment_number}</td>
                      <td className="py-2">{a.resident_name ?? "-"}</td>
                      <td className="py-2" dir="ltr">{displayPhone(a.resident_phone)}</td>
                      <td className="py-2">{roleLabel[a.role]}</td>
                      <td className="py-2">
                        {a.resident_id ? (
                          <Badge variant="success">מחובר</Badge>
                        ) : (
                          <code className="bg-muted rounded px-1.5 py-0.5 text-xs" dir="ltr">
                            {a.invite_code}
                          </code>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <AddApartmentForm />
          </CardContent>
        </Card>
      )}
    </>
  );
}
