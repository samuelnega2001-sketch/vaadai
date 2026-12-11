import type { Metadata, Viewport } from "next";
import { Assistant } from "next/font/google";
import "./globals.css";

import { AuthLinkHandler } from "@/components/auth/auth-link-handler";

const assistant = Assistant({
  subsets: ["hebrew", "latin"],
  variable: "--font-assistant",
  display: "swap",
});

export const metadata: Metadata = {
  title: "הועדשלי | ניהול ועד בית חכם",
  description: "ניהול ועד בית, גבייה אוטומטית בוואטסאפ ושקיפות מלאה בקופה",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="he" dir="rtl" className={assistant.variable}>
      <body>
        <AuthLinkHandler />
        {children}
      </body>
    </html>
  );
}
