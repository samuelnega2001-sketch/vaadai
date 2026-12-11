export type ActionState = { ok?: boolean; error?: string; message?: string };

/** Maps database errors to safe Hebrew messages (never leak internals to the client). */
export function friendlyDbError(error: { code?: string; message?: string } | null | undefined): string {
  if (!error) return "אירעה שגיאה. נסו שוב.";
  const m = error.message ?? "";
  if (m.includes("invalid invite code")) return "קוד ההזמנה שגוי או שכבר נוצל.";
  if (m.includes("terms of service")) return "יש לאשר את תנאי השימוש.";
  if (m.includes("committee roles")) return "רק יו״ר הוועד יכול לשנות תפקידים.";
  if (m.includes("at least one admin")) return "בבניין חייב להישאר לפחות יו״ר ועד אחד.";
  if (m.includes("WhatsApp consent")) return "רק הדייר עצמו יכול לאשר קבלת הודעות וואטסאפ.";
  if (error.code === "23505") return "רשומה כזו כבר קיימת (למשל מספר דירה כפול).";
  if (error.code === "23514") return "אחד הערכים אינו תקין.";
  if (error.code === "42501") return "אין לך הרשאה לפעולה זו.";
  return "אירעה שגיאה. נסו שוב.";
}
