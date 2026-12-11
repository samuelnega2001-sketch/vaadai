# הועדשלי (VaadAI)

מערכת SaaS לניהול ועדי בתים בישראל: גבייה אוטומטית בוואטסאפ, שקיפות קופה ואבטחה ברמת בנק.
עקרונות הארכיטקטורה והאבטחה המחייבים נמצאים ב-[CLAUDE.md](./CLAUDE.md).

## סטאק
Next.js 15 (App Router) · TypeScript · Tailwind CSS 4 · Shadcn/UI · Supabase (Postgres, Auth, Storage, Edge Functions) · Zod · Gemini 2.5 Flash

## הפעלה מקומית
```bash
cp .env.example .env.local   # כתובת ומפתח ציבורי של פרויקט Supabase כבר ממולאים. GEMINI_API_KEY אופציונלי
npm install
npm run dev                  # http://localhost:3000
```
כניסה עם קוד חד-פעמי במייל. בתבניות "Confirm signup" ו-"Magic Link" ב-Supabase (Authentication > Emails) יש להציג את `{{ .Token }}`. ב-Supabase: Authentication > URL Configuration, ה-Site URL צריך להיות `http://localhost:3000`
(ברירת המחדל), ולפריסה יש להוסיף את כתובת האתר ל-Redirect URLs.

## מסכים
| נתיב | מה יש בו |
|---|---|
| `/login` | כניסה עם קוד במייל (הדבקה ונכנסים אוטומטית), אישור תנאי שימוש ופרטיות (נשמר `privacy_consent_at`) |
| `/onboarding` | הקמת בניין (היוצר הופך ליו״ר), הצטרפות דייר עם קוד הזמנה, ייבוא רשימת דיירים מטקסט חופשי עם AI |
| `/dashboard` | יתרת קופה, הוצאות עם קבלות (Signed URLs), הוספת הוצאה עם פענוח קבלה ב-AI, הסכמה לוואטסאפ, ניהול דירות וקודי הזמנה |
| `/payments` | חיובים (דייר: שלו בלבד), קישור לתשלום מאובטח, הפקת חיובים חודשית, סימון תשלום ידני |
| `/tickets` | פתיחת תקלה עם סיווג דחיפות ב-AI, ניהול סטטוס לוועד |
| `/legal/terms`, `/legal/privacy` | תנאי שימוש ומדיניות פרטיות (טיוטה, לבדיקת עו״ד) |

## מסד נתונים
- `supabase/migrations/20261211105802_secure_schema.sql`: 8 טבלאות עם RLS, הפרדה מלאה בין בניינים, טריגרים אטומיים ליתרה,
  `audit_logs` בלתי ניתן למחיקה, באקט `receipts` פרטי.
- `supabase/migrations/*_app_features.sql`: קודי הזמנה חד-פעמיים (`claim_apartment`), יומן אידמפוטנטיות ל-webhooks,
  גבייה חודשית אידמפוטנטית, `record_payment` (נעילת שורה, בדיקת סכום, מניעת כפילות), `whatsapp_opt_out` ("הסר").
  פונקציות השירות סגורות ל-anon/authenticated ופתוחות רק ל-service_role.

החלה: `npx supabase link --project-ref nvnbspmqjjxbkaknztdz && npx supabase db push`

## Edge Functions
| פונקציה | אבטחה | מה עושה |
|---|---|---|
| `whatsapp-webhook` | חתימת HMAC `X-Hub-Signature-256`, zod, ניקוי קלט, אידמפוטנטיות לפי message id | "הסר" מסיר מתזכורות ומאשר, הודעה מדייר מוכר הופכת לקריאת שירות מסווגת |
| `payment-webhook` | טוקן סודי בהשוואה בזמן קבוע, zod, בדיקת סכום מול החיוב, אידמפוטנטיות לפי מזהה עסקה | רושם תשלום (היתרה מתעדכנת בטריגר) ומאשר מול Grow |
| `generate-monthly-billing` | `CRON_SECRET`, zod | מפיק חיובים, יוצר קישורי תשלום ושולח תזכורת אחת ביום רק למי שהסכים |

```bash
npx supabase functions deploy whatsapp-webhook payment-webhook generate-monthly-billing --project-ref nvnbspmqjjxbkaknztdz
cp supabase/functions/.env.example supabase/functions/.env   # למלא
npx supabase secrets set --env-file supabase/functions/.env --project-ref nvnbspmqjjxbkaknztdz
```
תזמון חודשי (pg_cron + pg_net, ב-SQL Editor):
```sql
select cron.schedule('monthly-billing', '0 7 1 * *', $$
  select net.http_post(
    url := 'https://nvnbspmqjjxbkaknztdz.supabase.co/functions/v1/generate-monthly-billing',
    headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>', 'Content-Type', 'application/json'),
    body := '{}'::jsonb);
$$);
```

## בדיקות
```bash
npm test                 # typecheck + lint + Edge Functions + DB
npm run test:db          # 113 בדיקות RLS / בידוד / יתרה / audit / גבייה / הסר (Postgres 16 רגיל, PGHOST=... )
npm run test:functions   # 26 בדיקות webhooks (דורש deno)
npm run build
```
`supabase/tests/00_supabase_stub.sql` מדמה את סכמות `auth` ו-`storage` ואינו מוחל על פרויקט אמיתי. CI מריץ הכול בכל PR.
