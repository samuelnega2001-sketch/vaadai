import type { Metadata } from "next";

import { ResetPasswordForm } from "./reset-password-form";

export const metadata: Metadata = { title: "בחירת סיסמה | הועדשלי" };

export default function ResetPasswordPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/40 px-4 py-10">
      <ResetPasswordForm />
    </main>
  );
}
