import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { getSession } from "@/lib/session";

import { CreateBuildingForm, JoinForm } from "./forms";
import { ResidentsImport } from "./residents-import";

export const metadata: Metadata = { title: "הקמת בניין | הועדשלי" };

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ step?: string }>;
}) {
  const s = await getSession();
  if (!s) redirect("/login?next=/onboarding");
  const { step } = await searchParams;
  const isStaff = s.current && (s.current.role === "admin" || s.current.role === "treasurer");

  return (
    <main className="bg-muted/30 min-h-dvh px-4 py-10">
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <header className="text-center">
          <h1 className="text-3xl font-bold">
            {step === "residents" ? "הוספת הדיירים" : "ברוכים הבאים להועדשלי"}
          </h1>
          <p className="text-muted-foreground mt-2">
            {step === "residents"
              ? `מדביקים את רשימת הדיירים כמו שהיא, וה-AI מסדר אותה בטבלה. בניין: ${s.current?.building.name ?? ""}`
              : "פתיחת בניין חדש לוקחת פחות מדקה. דייר/ת? הזינו את קוד ההזמנה שקיבלתם מהוועד."}
          </p>
        </header>

        {step === "residents" && isStaff ? (
          <ResidentsImport />
        ) : (
          <div className="grid gap-6 md:grid-cols-5">
            <div className="md:col-span-3">
              <CreateBuildingForm />
            </div>
            <div className="md:col-span-2">
              <JoinForm />
            </div>
          </div>
        )}

        {s.memberships.length > 0 && (
          <p className="text-center text-sm">
            <Link href="/dashboard" className="text-primary underline">
              {step === "residents" ? "סיימתי, למעבר ללוח הבקרה" : "חזרה ללוח הבקרה"}
            </Link>
          </p>
        )}
      </div>
    </main>
  );
}
