# VaadAI

מערכת SaaS לניהול ועדי בתים בישראל: גבייה אוטומטית בוואטסאפ, שקיפות קופה ואבטחה ברמת בנק.
עקרונות הארכיטקטורה והאבטחה המחייבים נמצאים ב-[CLAUDE.md](./CLAUDE.md).

## סטאק
Next.js 15 (App Router) · TypeScript · Tailwind CSS 4 · Shadcn/UI · Supabase (Postgres, Auth, Storage) · Zod

## הפעלה מקומית
```bash
cp .env.example .env.local   # למלא URL ו-anon key של פרויקט Supabase
npm install
npm run dev
```

## מסד נתונים
המיגרציה `supabase/migrations/20261209000001_secure_schema.sql` כוללת:
- 8 טבלאות עם RLS על כולן והפרדה מלאה בין בניינים.
- דייר: קריאה בלבד (ורק את החיובים והדירה של עצמו). ועד (admin/treasurer): כתיבה.
- Triggers אטומיים ל-`buildings.current_balance` ותיעוד בלתי ניתן למחיקה ב-`audit_logs`.
- באקט `receipts` פרטי, גישה דרך Signed URLs בלבד. נתיב קובץ: `{building_id}/{record_id}/{file}`.
- RPC: `create_building(...)` לפתיחת בניין (היוצר הופך ל-admin), `set_whatsapp_consent(apartment_id, opt_in)`.

החלה על פרויקט: `supabase link --project-ref <ref> && supabase db push`

## בדיקות אבטחה
73 בדיקות בידוד, הרשאות, יתרה ו-audit שרצות על Postgres רגיל:
```bash
PGHOST=localhost PGUSER=postgres ./supabase/tests/run.sh
```
`supabase/tests/00_supabase_stub.sql` מדמה את סכמות `auth` ו-`storage` ואינו מוחל על פרויקט אמיתי.
