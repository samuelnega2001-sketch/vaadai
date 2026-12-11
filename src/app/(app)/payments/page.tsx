import { CircleCheck, CreditCard, Hourglass, PieChart, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { IconChip } from "@/components/ui/icon-chip";
import type { PaymentRequest } from "@/lib/database.types";
import { formatDate, formatILS, formatMonth, paymentStatusLabel } from "@/lib/format";
import { requireMembership } from "@/lib/session";

import { setPaymentStatus } from "./actions";
import { GenerateBillingForm } from "./generate-billing-form";

export const metadata: Metadata = { title: "תשלומים | הועדשלי" };

type Row = PaymentRequest & { apartment: { apartment_number: string; resident_name: string | null } | null };

const statusVariant = { paid: "success", pending: "warning", overdue: "danger", cancelled: "secondary" } as const;

export default async function PaymentsPage() {
  const s = await requireMembership();
  // RLS: residents receive only their own charges; the committee receives all.
  const { data } = await s.supabase
    .from("payment_requests")
    .select("*, apartment:apartments(apartment_number, resident_name)")
    .eq("building_id", s.current.building_id)
    .order("billing_month", { ascending: false })
    .limit(300);
  const rows = (data ?? []) as unknown as Row[];

  const open = rows.filter((r) => r.status === "pending" || r.status === "overdue");
  const billable = rows.filter((r) => r.status !== "cancelled");
  const paidCount = billable.filter((r) => r.status === "paid").length;
  const collected = billable.filter((r) => r.status === "paid").reduce((a, r) => a + Number(r.amount), 0);
  const outstanding = open.reduce((a, r) => a + Number(r.amount), 0);
  const rate = billable.length ? Math.round((paidCount / billable.length) * 100) : 0;
  const now = new Date();
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  return (
    <>
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <Card className="col-span-2 sm:col-span-1">
          <CardHeader className="flex items-center gap-3">
            <IconChip icon={Hourglass} tone="amber" />
            <div className="flex flex-col gap-1">
              <CardDescription>{s.isStaff ? "יתרה פתוחה לגבייה" : "יתרה לתשלום"}</CardDescription>
              <CardTitle className="text-3xl tabular-nums">{formatILS(outstanding)}</CardTitle>
            </div>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="flex flex-col gap-2">
            <IconChip icon={CircleCheck} tone="emerald" />
            <CardDescription>שולם</CardDescription>
            <CardTitle className="text-2xl tabular-nums sm:text-3xl">{formatILS(collected)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="flex flex-col gap-2">
            <IconChip icon={PieChart} tone="violet" />
            <CardDescription>אחוז גבייה</CardDescription>
            <CardTitle className="text-2xl tabular-nums sm:text-3xl">{rate}%</CardTitle>
            <div
              className="bg-secondary h-2.5 w-full overflow-hidden rounded-full"
              role="progressbar"
              aria-label="אחוז גבייה"
              aria-valuenow={rate}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="bg-primary h-full rounded-full shadow-[0_0_12px] shadow-sky-400/60" style={{ width: `${rate}%` }} />
            </div>
          </CardHeader>
        </Card>
      </section>

      {s.isStaff && <GenerateBillingForm defaultMonth={thisMonth} />}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-3">
            <IconChip icon={CreditCard} tone="violet" /> {s.isStaff ? "חיובי הבניין" : "החיובים שלי"}
          </CardTitle>
          <CardDescription className="flex items-center gap-1">
            <ShieldCheck className="size-4" aria-hidden />
            התשלום מתבצע בעמוד מאובטח של חברת סליקה מורשית. פרטי כרטיס אשראי לא נשמרים אצלנו.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <p className="text-muted-foreground py-6 text-center text-sm">אין חיובים עדיין.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {rows.map((r) => (
                <li key={r.id} className="bg-muted/60 flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3">
                  <div>
                    <div className="flex items-center gap-2 font-semibold">
                      {formatMonth(r.billing_month)}
                      <Badge variant={statusVariant[r.status]}>{paymentStatusLabel[r.status]}</Badge>
                    </div>
                    <div className="text-muted-foreground text-xs">
                      דירה {r.apartment?.apartment_number}
                      {s.isStaff && r.apartment?.resident_name ? ` · ${r.apartment.resident_name}` : ""}
                      {r.paid_at ? ` · שולם ב-${formatDate(r.paid_at)}` : ""}
                      {r.reminder_count > 0 ? ` · ${r.reminder_count} תזכורות` : ""}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-bold tabular-nums">{formatILS(r.amount)}</span>
                    {(r.status === "pending" || r.status === "overdue") && r.payment_link && (
                      <Button asChild size="sm">
                        <a href={r.payment_link} target="_blank" rel="noopener noreferrer">
                          לתשלום
                        </a>
                      </Button>
                    )}
                    {s.isStaff && r.status !== "paid" && r.status !== "cancelled" && (
                      <form action={setPaymentStatus} className="flex gap-1">
                        <input type="hidden" name="id" value={r.id} />
                        <Button size="sm" variant="outline" name="status" value="paid" type="submit">
                          סמן כשולם
                        </Button>
                        <Button size="sm" variant="ghost" name="status" value="cancelled" type="submit">
                          ביטול
                        </Button>
                      </form>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
