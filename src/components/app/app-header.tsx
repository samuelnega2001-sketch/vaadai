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
      <header className="bg-background/95 sticky top-0 z-20 border-b backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4">
          <Link href="/dashboard" className="flex items-center gap-2 font-bold">
            <Building2 className="text-primary size-5" aria-hidden />
            הועדשלי
          </Link>
          {memberships.length > 1 ? (
            <form action={switchBuilding} className="min-w-0">
              <select
                name="building_id"
                aria-label="בחירת בניין"
                defaultValue={currentBuildingId}
                onChange={(e) => e.currentTarget.form?.requestSubmit()}
                className="max-w-44 truncate rounded-md border bg-transparent px-2 py-1 text-sm"
              >
                {memberships.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </form>
          ) : (
            <span className="text-muted-foreground truncate text-sm">{current?.name}</span>
          )}
          <nav className="ms-4 hidden gap-1 md:flex" aria-label="ניווט ראשי">
            {nav.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm",
                  pathname.startsWith(href) ? "bg-secondary font-medium" : "hover:bg-accent",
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
                className="hover:bg-accent flex items-center gap-1 rounded-md px-2 py-1.5 text-sm"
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
        className="bg-background fixed inset-x-0 bottom-0 z-20 grid grid-cols-3 border-t md:hidden"
        aria-label="ניווט ראשי"
      >
        {nav.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex flex-col items-center gap-0.5 py-2 text-xs",
              pathname.startsWith(href) ? "text-primary font-semibold" : "text-muted-foreground",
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
