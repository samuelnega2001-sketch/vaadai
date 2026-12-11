import { Building2, MessageCircle, ShieldCheck, Sparkles, Wallet } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { IconChip } from "@/components/ui/icon-chip";

const tones = ["violet", "teal", "pink", "amber", "sky"] as const;

const features = [
  { icon: Wallet, title: "גבייה אוטומטית", description: "חיוב חודשי, קישור תשלום מאובטח ותזכורות בוואטסאפ, רק למי שהסכים." },
  { icon: Building2, title: "שקיפות קופה", description: "יתרה בזמן אמת וכל הוצאה עם קבלה, גלויה לכל הדיירים." },
  { icon: Sparkles, title: "AI שעובד בשבילכם", description: "צילום קבלה ממלא את ההוצאה, ורשימת דיירים מוואטסאפ הופכת לטבלה." },
  { icon: MessageCircle, title: "תקלות בוואטסאפ", description: "דייר שולח הודעה, הוועד מקבל קריאה מסווגת לפי דחיפות." },
  { icon: ShieldCheck, title: "אבטחה ברמת בנק", description: "הפרדה מלאה בין בניינים ויומן ביקורת שאי אפשר למחוק." },
];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-12 px-4 py-16">
      <section className="flex flex-col items-center gap-5 text-center">
        <div className="bg-brand shadow-glow flex size-16 items-center justify-center rounded-3xl">
          <Building2 className="size-7" aria-hidden />
        </div>
        <h1 className="text-brand text-5xl font-extrabold tracking-tight sm:text-6xl">הועדשלי</h1>
        <p className="text-muted-foreground max-w-xl text-lg">
          ניהול ועד בית חכם: גבייה אוטומטית, שקיפות מלאה בקופה וטיפול בתקלות. בעברית, מהנייד.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button size="lg" asChild>
            <Link href="/login">כניסה / הרשמה</Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link href="/login?next=/onboarding">פתיחת בניין חדש</Link>
          </Button>
        </div>
      </section>
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {features.map(({ icon, title, description }, i) => (
          <Card key={title}>
            <CardHeader>
              <IconChip icon={icon} tone={tones[i % tones.length]} className="mb-1 size-12" />
              <CardTitle>{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </CardHeader>
          </Card>
        ))}
      </section>
      <footer className="text-muted-foreground flex justify-center gap-4 text-sm">
        <Link href="/legal/terms" className="underline">תנאי שימוש</Link>
        <Link href="/legal/privacy" className="underline">מדיניות פרטיות</Link>
      </footer>
    </main>
  );
}
