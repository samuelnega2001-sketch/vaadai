"use client";

import { Building2, LayoutDashboard, LogOut, Wallet, Wrench } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { switchBuilding } from "@/app/(app)/actions";
import { roleLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

const nav = [
  { href: "/dashboard", label: "קופה ושקיפות", icon: LayoutDashboard },
  { href: "/payments", label: "תשלומים", icon: Wallet },
  { href: "/tickets", label: "תקלות", icon: Wrench },
];

type Props = {
  memberships: { id: string; name: string; role: string }[];
  currentBuildingId: string;
  name: string;
};

export function AppHeader({ memberships, currentBuildingId, name }: Props) {
  const pathname = usePathname();
  const current = memberships.find((m) => m.id === currentBuildingId);

  return (
    <>
      <header className="bg-background/75 sticky top-0 z-20 border-b border-white/70 backdrop-blur-lg">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-4">
          <Link href="/dashboard" className="flex items-center gap-2 text-lg font-extrabold">
            <span className="bg-brand shadow-glow flex size-9 items-center justify-center rounded-xl">
              <Building2 className="size-5" aria-hidden />
            </span>
            הועדשלי
          </Link>
          {memberships.length > 1 ? (
            <form action={switchBuilding} className="min-w-0">
              <select
                name="building_id"
                aria-label="בחירת בניין"
                defaultValue={currentBuildingId}
                onChange={(e) => e.currentTarget.form?.requestSubmit()}
                className="bg-card h-10 max-w-44 truncate rounded-xl border px-2 text-sm"
              >
                {memberships.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </form>
          ) : (
            <span className="bg-secondary text-secondary-foreground truncate rounded-full px-3 py-1 text-sm font-medium">{current?.name}</span>
          )}
          <nav className="ms-4 hidden gap-1 md:flex" aria-label="ניווט ראשי">
            {nav.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                aria-current={pathname.startsWith(href) ? "page" : undefined}
                className={cn(
                  "flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-medium transition-colors",
                  pathname.startsWith(href)
                    ? "bg-primary text-primary-foreground shadow-glow"
                    : "text-muted-foreground hover:bg-secondary hover:text-secondary-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </Link>
            ))}
          </nav>
          <div className="ms-auto flex items-center gap-2">
            <span className="text-muted-foreground hidden text-sm sm:inline">
              {name} · {current ? roleLabel[current.role] : ""}
            </span>
            <form action="/auth/signout" method="post">
              <button
                type="submit"
                className="text-muted-foreground hover:bg-secondary hover:text-secondary-foreground flex size-11 items-center justify-center gap-1 rounded-xl text-sm sm:w-auto sm:px-3"
                aria-label="יציאה"
              >
                <LogOut className="size-4" aria-hidden />
                <span className="hidden sm:inline">יציאה</span>
              </button>
            </form>
          </div>
        </div>
      </header>
      {/* Mobile bottom navigation */}
      <nav
        className="fixed inset-x-3 bottom-3 z-20 grid grid-cols-3 gap-1 rounded-3xl border border-white/80 bg-card/90 p-1.5 shadow-soft backdrop-blur-lg md:hidden"
        style={{ marginBottom: "env(safe-area-inset-bottom)" }}
        aria-label="ניווט ראשי"
      >
        {nav.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={pathname.startsWith(href) ? "page" : undefined}
            className={cn(
              "flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl text-xs font-medium transition-colors",
              pathname.startsWith(href)
                ? "bg-brand shadow-glow font-bold"
                : "text-muted-foreground hover:bg-secondary hover:text-secondary-foreground",
            )}
          >
            <Icon className="size-5" aria-hidden />
            {label}
          </Link>
        ))}
      </nav>
    </>
  );
}
