import { FileText, MessageCircle, Receipt, TrendingDown, TrendingUp, Users } from "lucide-react";
import Link from "next/link";
import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
        <Card className="sm:col-span-2">
          <CardHeader>
            <CardDescription>יתרת קופת הבניין</CardDescription>
            <CardTitle className={`text-4xl ${balance < 0 ? "text-red-600" : ""}`}>{formatILS(balance)}</CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground flex flex-wrap gap-4 text-sm">
            <span className="flex items-center gap-1">
              <TrendingDown className="size-4" aria-hidden /> הוצאות החודש: {formatILS(monthExpenses)}
            </span>
            <span className="flex items-center gap-1">
              <TrendingUp className="size-4" aria-hidden /> דמי ועד חודשיים: {formatILS(b.monthly_fee_default)}
            </span>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>{b.address}, {b.city}</CardDescription>
            <CardTitle>{b.name}</CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground text-sm">
            {b.total_apartments} דירות · התפקיד שלך: {roleLabel[s.current.role]}
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageCircle className="size-5" aria-hidden /> תזכורות בוואטסאפ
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
          <CardTitle className="flex items-center gap-2">
            <Receipt className="size-5" aria-hidden /> הוצאות הבניין
          </CardTitle>
          <CardDescription>שקיפות מלאה: כל הוצאה עם קבלה, גלויה לכל הדיירים.</CardDescription>
        </CardHeader>
        <CardContent>
          {expenses.length === 0 ? (
            <p className="text-muted-foreground py-6 text-center text-sm">עדיין לא נרשמו הוצאות.</p>
          ) : (
            <ul className="divide-y">
              {expenses.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 font-medium">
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
                        className="text-primary flex items-center gap-1 text-sm underline"
                      >
                        <FileText className="size-4" aria-hidden /> קבלה
                      </a>
                    )}
                    <span className="font-semibold tabular-nums">{formatILS(e.amount)}</span>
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
            <CardTitle className="flex items-center gap-2">
              <Users className="size-5" aria-hidden /> דירות ודיירים
            </CardTitle>
            <CardDescription>
              לכל דירה שעוד לא הצטרפה יש קוד הזמנה חד-פעמי. שלחו אותו לדייר, והוא יזין אותו בכניסה הראשונה.{" "}
              <Link href="/onboarding?step=residents" className="text-primary underline">
                ייבוא רשימת דיירים עם AI
              </Link>
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="overflow-x-auto">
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
