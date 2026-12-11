const ils = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS" });
const dateFmt = new Intl.DateTimeFormat("he-IL", { dateStyle: "medium", timeZone: "Asia/Jerusalem" });
const monthFmt = new Intl.DateTimeFormat("he-IL", { month: "long", year: "numeric", timeZone: "UTC" });

export const formatILS = (n: number | string) => ils.format(Number(n));
export const formatDate = (d: string) => dateFmt.format(new Date(d));
export const formatMonth = (d: string) => monthFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`));

export const paymentStatusLabel: Record<string, string> = {
  pending: "ממתין לתשלום",
  paid: "שולם",
  overdue: "באיחור",
  cancelled: "בוטל",
};
export const ticketStatusLabel: Record<string, string> = {
  open: "פתוחה",
  in_progress: "בטיפול",
  resolved: "טופלה",
  closed: "סגורה",
};
export const urgencyLabel: Record<string, string> = {
  low: "נמוכה",
  medium: "בינונית",
  high: "גבוהה",
  critical: "דחופה מאוד",
};
export const roleLabel: Record<string, string> = {
  admin: "יו״ר ועד",
  treasurer: "גזבר",
  resident: "דייר",
};
export const expenseCategories: Record<string, string> = {
  cleaning: "ניקיון",
  electricity: "חשמל",
  water: "מים",
  elevator: "מעלית",
  gardening: "גינון",
  repairs: "תיקונים",
  insurance: "ביטוח",
  other: "אחר",
};
export const ticketCategories: Record<string, string> = {
  plumbing: "אינסטלציה",
  electricity: "חשמל",
  elevator: "מעלית",
  cleaning: "ניקיון",
  gardening: "גינון",
  security: "ביטחון ושערים",
  general: "כללי",
};
