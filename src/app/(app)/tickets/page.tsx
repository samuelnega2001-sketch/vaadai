import { Wrench } from "lucide-react";
import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { IconChip } from "@/components/ui/icon-chip";
import type { MaintenanceTicket } from "@/lib/database.types";
import { formatDate, ticketCategories, ticketStatusLabel, urgencyLabel } from "@/lib/format";
import { requireMembership } from "@/lib/session";

import { setTicketStatus } from "./actions";
import { NewTicketForm } from "./new-ticket-form";

export const metadata: Metadata = { title: "תקלות | הועדשלי" };

const urgencyVariant = { low: "secondary", medium: "outline", high: "warning", critical: "danger" } as const;
const urgencyStripe = {
  low: "border-s-sky-400",
  medium: "border-s-violet-400",
  high: "border-s-amber-500",
  critical: "border-s-red-500",
} as const;
const nextStatus: Record<string, { value: string; label: string } | undefined> = {
  open: { value: "in_progress", label: "התחל טיפול" },
  in_progress: { value: "resolved", label: "סמן כטופל" },
  resolved: { value: "closed", label: "סגור" },
};

export default async function TicketsPage() {
  const s = await requireMembership();
  const { data } = await s.supabase
    .from("maintenance_tickets")
    .select("*")
    .eq("building_id", s.current.building_id)
    .order("created_at", { ascending: false })
    .limit(200);
  const tickets = (data ?? []) as MaintenanceTicket[];
  const openCount = tickets.filter((t) => t.status === "open" || t.status === "in_progress").length;

  return (
    <>
      <NewTicketForm />
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-3">
            <IconChip icon={Wrench} tone="amber" /> קריאות שירות
          </CardTitle>
          <CardDescription>{openCount} פתוחות · אפשר לפתוח קריאה גם בהודעת וואטסאפ לבוט הוועד.</CardDescription>
        </CardHeader>
        <CardContent>
          {tickets.length === 0 ? (
            <p className="text-muted-foreground py-6 text-center text-sm">אין קריאות שירות.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {tickets.map((t) => {
                const next = nextStatus[t.status];
                return (
                  <li
                    key={t.id}
                    className={`bg-muted/60 flex flex-wrap items-start justify-between gap-3 rounded-2xl border-s-4 p-3 ${urgencyStripe[t.urgency]}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 font-semibold">
                        {t.title}
                        <Badge variant={urgencyVariant[t.urgency]}>דחיפות {urgencyLabel[t.urgency]}</Badge>
                        <Badge variant="outline">{ticketCategories[t.category] ?? t.category}</Badge>
                      </div>
                      {t.description && (
                        <p className="text-muted-foreground mt-1 text-sm whitespace-pre-wrap">{t.description}</p>
                      )}
                      <div className="text-muted-foreground mt-1 text-xs">
                        {formatDate(t.created_at)} · {ticketStatusLabel[t.status]}
                      </div>
                    </div>
                    {s.isStaff && next && (
                      <form action={setTicketStatus}>
                        <input type="hidden" name="id" value={t.id} />
                        <Button size="sm" variant="outline" name="status" value={next.value} type="submit">
                          {next.label}
                        </Button>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
