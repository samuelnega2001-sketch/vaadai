import { AppHeader } from "@/components/app/app-header";
import { requireMembership } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await requireMembership();
  return (
    <div className="bg-muted/30 min-h-dvh">
      <AppHeader
        memberships={s.memberships.map((m) => ({ id: m.building_id, name: m.building.name, role: m.role }))}
        currentBuildingId={s.current.building_id}
        name={s.profile?.full_name ?? s.email ?? ""}
      />
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 pb-24 md:pb-6">{children}</main>
    </div>
  );
}
