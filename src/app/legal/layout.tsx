import Link from "next/link";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <nav className="mb-6 flex gap-4 text-sm">
        <Link href="/" className="text-primary underline">דף הבית</Link>
        <Link href="/legal/terms" className="text-primary underline">תנאי שימוש</Link>
        <Link href="/legal/privacy" className="text-primary underline">מדיניות פרטיות</Link>
      </nav>
      <article className="flex flex-col gap-4 leading-relaxed [&_h1]:text-3xl [&_h1]:font-bold [&_h2]:mt-4 [&_h2]:text-xl [&_h2]:font-semibold [&_li]:ms-5 [&_ul]:list-disc [&_ul]:space-y-1">
        {children}
      </article>
    </main>
  );
}
