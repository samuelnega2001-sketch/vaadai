import { AppHeader } from "@/components/app/app-header";
import { requireMembership } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await requireMembership();
  return (
    <div className="min-h-dvh">
      {s.demo && (
        <div className="border-b border-amber-300/20 bg-amber-400/10 px-4 py-2 text-center text-sm text-amber-100">
          מצב תצוגה: אלה נתוני דוגמה, ושום דבר לא נשמר.{" "}
          <a href="/onboarding?step=residents" className="underline">
            מסך הוספת דיירים
          </a>{" "}
          ·{" "}
          <a href="/demo/exit" className="underline">
            יציאה ממצב תצוגה
          </a>
        </div>
      )}
      <AppHeader
        memberships={s.memberships.map((m) => ({ id: m.building_id, name: m.building.name, role: m.role }))}
        currentBuildingId={s.current.building_id}
        name={s.profile?.full_name ?? s.email ?? ""}
      />
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 pb-32 md:pb-8">{children}</main>
    </div>
  );
}
