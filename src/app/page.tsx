import { Building2, ShieldCheck, Wallet } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const features = [
  {
    icon: Wallet,
    title: "גבייה אוטומטית",
    description: "תזכורות תשלום בוואטסאפ, רק לדיירים שנתנו הסכמה מפורשת.",
  },
  {
    icon: Building2,
    title: "שקיפות קופה",
    description: "יתרה מתעדכנת בזמן אמת עם כל הוצאה ותשלום.",
  },
  {
    icon: ShieldCheck,
    title: "אבטחה ברמת בנק",
    description: "הפרדה מלאה בין בניינים ותיעוד בלתי ניתן למחיקה של כל פעולה כספית.",
  },
];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-4xl flex-col gap-10 px-4 py-16">
      <section className="flex flex-col gap-4 text-center">
        <h1 className="text-4xl font-bold tracking-tight">VaadAI</h1>
        <p className="text-muted-foreground text-lg">ניהול ועד בית חכם, מאובטח ושקוף</p>
        <div>
          <Button size="lg">התחילו עכשיו</Button>
        </div>
      </section>
      <section className="grid gap-4 sm:grid-cols-3">
        {features.map(({ icon: Icon, title, description }) => (
          <Card key={title}>
            <CardHeader>
              <Icon className="text-primary size-6" aria-hidden />
              <CardTitle>{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </CardHeader>
            <CardContent />
          </Card>
        ))}
      </section>
    </main>
  );
}
