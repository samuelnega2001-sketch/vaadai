import "server-only";

import type {
  Apartment,
  Building,
  Expense,
  MaintenanceTicket,
  PaymentRequest,
  Profile,
} from "@/lib/database.types";

/**
 * Demo mode: lets the owner look around every screen with sample data and no
 * sign-in. Development only (never in a production build), opt-in by cookie.
 * It never touches Supabase: reads return fixed sample rows, writes are refused.
 */
export const DEMO_COOKIE = "vaad_demo";

export function demoAllowed(): boolean {
  return process.env.NODE_ENV !== "production";
}

const BUILDING_ID = "00000000-0000-4000-8000-000000000001";
const USER_ID = "00000000-0000-4000-8000-0000000000aa";
const now = new Date();
const iso = (daysAgo: number) => new Date(now.getTime() - daysAgo * 86_400_000).toISOString();
const day = (daysAgo: number) => iso(daysAgo).slice(0, 10);
const month = (monthsAgo: number) => {
  const d = new Date(now.getFullYear(), now.getMonth() - monthsAgo, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
};

export const demoBuilding: Building = {
  id: BUILDING_ID,
  name: "בית הדקלים",
  address: "הרצל 12",
  city: "רמת גן",
  total_apartments: 8,
  monthly_fee_default: 250,
  current_balance: 18_430,
  subscription_status: "trial",
  terms_accepted_at: iso(30),
  created_at: iso(60),
};

export const demoProfile: Profile = {
  id: USER_ID,
  full_name: "סמואל (דוגמה)",
  phone: null,
  privacy_consent_at: iso(30),
  created_at: iso(60),
};

const residents: [string, number, string, string | null, boolean][] = [
  ["1", 0, "סמואל (דוגמה)", "+972501234567", true],
  ["2", 0, "רונית כהן", "+972521112233", true],
  ["3", 1, "דוד לוי", "+972541231234", false],
  ["4", 1, "מיכל אברהם", "+972503334455", true],
  ["5", 2, "יוסי מזרחי", "+972527778899", true],
  ["6", 2, "נועה פרץ", null, false],
  ["7", 3, "אבי ביטון", "+972586665544", true],
  ["8", 3, "שירה דהן", "+972549990011", false],
];

export const demoApartments: Apartment[] = residents.map(([num, floor, name, phone, wa], i) => ({
  id: `00000000-0000-4000-8000-1000000000${String(i + 1).padStart(2, "0")}`,
  building_id: BUILDING_ID,
  apartment_number: num,
  floor,
  resident_id: i === 0 ? USER_ID : null,
  resident_name: name,
  resident_phone: phone,
  custom_monthly_fee: num === "8" ? 300 : null,
  role: i === 0 ? "admin" : i === 3 ? "treasurer" : "resident",
  whatsapp_opt_in: wa,
  whatsapp_consent_at: wa ? iso(20) : null,
  invite_code: i === 0 ? null : `demo${String(i).padStart(12, "0")}`,
  created_at: iso(50),
}));

export const demoExpenses: Expense[] = [
  ["חברת הניקיון שמש", "ניקיון", 1200, 3, "ניקיון חודשי של חדר המדרגות"],
  ["חברת חשמל", "חשמל", 486.4, 6, "חשבון חשמל משותף"],
  ["מעליות הצפון", "מעלית", 950, 12, "שירות תקופתי למעלית"],
  ["גנן הבית", "גינון", 400, 15, null],
  ["אינסטלציה מהירה", "תיקונים", 780, 22, "תיקון נזילה בלובי"],
  ["מי רמת גן", "מים", 312.9, 35, "מים לגינה ולניקיון"],
].map(([vendor, category, amount, ago, desc], i) => ({
  id: `00000000-0000-4000-8000-2000000000${String(i + 1).padStart(2, "0")}`,
  building_id: BUILDING_ID,
  uploaded_by: USER_ID,
  vendor_name: vendor as string,
  category: category as string,
  amount: amount as number,
  expense_date: day(ago as number),
  description: desc as string | null,
  receipt_image_url: null,
  is_ai_parsed: i % 2 === 0,
  created_at: iso(ago as number),
}));

export const demoPayments: (PaymentRequest & {
  apartment: { apartment_number: string; resident_name: string | null };
})[] = [0, 1].flatMap((monthsAgo) =>
  demoApartments.map((a, i) => {
    const status: PaymentRequest["status"] =
      monthsAgo === 1 ? (i === 5 ? "overdue" : "paid") : i % 3 === 0 ? "paid" : i === 5 ? "overdue" : "pending";
    return {
      id: `00000000-0000-4000-8000-3${monthsAgo}00000000${String(i + 1).padStart(2, "0")}`,
      building_id: BUILDING_ID,
      apartment_id: a.id,
      billing_month: month(monthsAgo),
      amount: a.custom_monthly_fee ?? demoBuilding.monthly_fee_default,
      status,
      payment_link: null,
      external_transaction_id: status === "paid" ? `demo-${monthsAgo}-${i}` : null,
      receipt_url: null,
      paid_at: status === "paid" ? iso(monthsAgo * 30 + 2) : null,
      reminder_count: status === "paid" ? 0 : 1,
      created_at: iso(monthsAgo * 30 + 5),
      apartment: { apartment_number: a.apartment_number, resident_name: a.resident_name },
    };
  }),
);

export const demoTickets: MaintenanceTicket[] = [
  ["נורה שרופה בקומה 2", "חשמל", "low", "open", 1],
  ["נזילה מהתקרה בחניון", "אינסטלציה", "high", "in_progress", 3],
  ["דלת הכניסה לא נסגרת", "כללי", "medium", "open", 5],
  ["המעלית נתקעה בין קומות", "מעלית", "critical", "resolved", 14],
].map(([title, category, urgency, status, ago], i) => ({
  id: `00000000-0000-4000-8000-4000000000${String(i + 1).padStart(2, "0")}`,
  building_id: BUILDING_ID,
  reported_by: USER_ID,
  title: title as string,
  description: null,
  category: category as string,
  urgency: urgency as MaintenanceTicket["urgency"],
  status: status as MaintenanceTicket["status"],
  image_url: null,
  created_at: iso(ago as number),
}));

const tables: Record<string, unknown[]> = {
  buildings: [demoBuilding],
  profiles: [demoProfile],
  apartments: demoApartments,
  expenses: demoExpenses,
  payment_requests: demoPayments,
  maintenance_tickets: demoTickets,
};

const refused = { data: null, error: { message: "מצב תצוגה: שמירה אינה זמינה בנתוני הדוגמה." } };

/** Minimal stand-in for the Supabase client: chainable reads, refused writes. */
function demoQuery(table: string) {
  let single = false;
  let write = false;
  const builder: Record<string, unknown> = {};
  const chain = () => builder;
  for (const m of ["select", "eq", "neq", "in", "is", "order", "limit", "range", "gte", "lte", "match"]) {
    builder[m] = chain;
  }
  for (const m of ["insert", "update", "upsert", "delete"]) {
    builder[m] = () => {
      write = true;
      return builder;
    };
  }
  builder.single = builder.maybeSingle = () => {
    single = true;
    return builder;
  };
  builder.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => {
    const rows = tables[table] ?? [];
    const result = write ? refused : { data: single ? (rows[0] ?? null) : rows, error: null };
    return Promise.resolve(result).then(resolve, reject);
  };
  return builder;
}

export function createDemoClient() {
  return {
    from: demoQuery,
    rpc: async () => refused,
    storage: {
      from: () => ({
        upload: async () => refused,
        createSignedUrls: async () => ({ data: [], error: null }),
        createSignedUrl: async () => ({ data: null, error: null }),
      }),
    },
  };
}

export function demoSession() {
  const memberships = demoApartments
    .filter((a) => a.resident_id === USER_ID)
    .map((a) => ({ ...a, building: demoBuilding }));
  const current = memberships[0];
  return {
    // Typed as the real client so pages compile unchanged; only the subset above is used.
    supabase: createDemoClient() as unknown as import("@supabase/supabase-js").SupabaseClient<
      import("@/lib/database.types").Database
    >,
    userId: USER_ID,
    email: "demo@example.com",
    profile: demoProfile,
    memberships,
    current,
    isStaff: true,
    demo: true as const,
  };
}
