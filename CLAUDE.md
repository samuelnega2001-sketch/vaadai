# VaadAI - Production SaaS Architecture & Security Constitution

## Core Stack
- **Frontend:** Next.js 15 (App Router), TypeScript, Tailwind CSS, Shadcn/UI, Lucide Icons.
- **Language & Direction:** Hebrew (`dir="rtl"`, `lang="he"`), Assistant/Heebo Google Fonts, Mobile-First responsive design.
- **Backend & DB:** Supabase (PostgreSQL, Auth, Storage, Edge Functions in Deno).
- **Integrations:** Gemini 2.5 Flash API (Receipt OCR & Ticket Triage), Green API / Meta WhatsApp Cloud API, Meshulam / Grow Payment API.

## Non-Negotiable Security & Compliance Standards (Israeli Market)
1. **Strict Multi-Tenant Isolation (RLS):** Every table MUST have Row Level Security enabled. Users can ONLY access records matching their `building_id` verified via `auth.uid()`. No exceptions.
2. **Zero-Trust Webhooks:** All incoming webhooks (WhatsApp, Payment providers) MUST verify cryptographic signatures/secret tokens, validate payloads with `zod`, sanitize inputs against XSS/SQLi, and enforce **Idempotency** (preventing duplicate financial transactions).
3. **PCI-DSS & Financial Safety:** NEVER store credit card numbers, CVVs, or raw bank credentials in our database. Use hosted payment links/iframes from certified Israeli providers (Meshulam/Grow).
4. **Israeli Privacy Law (תשמ"א-1981 & Amendment 13) & Anti-Spam Law (סעיף 30א):**
   - Store minimal PII (Personally Identifiable Information).
   - Every resident must have explicit `consent_given` and `consent_timestamp` before receiving automated WhatsApp reminders, plus a working "הסר" (opt-out) handler.
   - Generate an automated audit log (`audit_logs` table) for every financial action (expense added, payment confirmed, fee modified).
5. **High Concurrency (1,000+ Concurrent Users):** Use atomic PostgreSQL triggers for balance updates, connection pooling, indexed foreign keys, and rate limiting on public endpoints.