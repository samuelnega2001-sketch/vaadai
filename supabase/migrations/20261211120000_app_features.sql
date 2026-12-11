-- =============================================================================
-- VaadAI | Migration 0002: application features
-- -----------------------------------------------------------------------------
-- * Resident invitations: each unclaimed apartment carries a random invite code;
--   a signed-in user claims it via public.claim_apartment(code).
-- * Webhook idempotency ledger (public.webhook_events), service_role only.
-- * Monthly billing (atomic, idempotent: one charge per apartment per month).
-- * Payment recording for the payment webhook (row-locked, idempotent).
-- * WhatsApp "הסר" opt-out and phone lookup for the WhatsApp webhook.
-- All service-only RPCs are revoked from anon/authenticated explicitly, since
-- Supabase grants EXECUTE on new public functions to those roles by default.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Helpers
-- -----------------------------------------------------------------------------

-- Israeli phone normaliser: digits only, local 0XXXXXXXXX -> 972XXXXXXXXX.
create or replace function private.normalize_il_phone(p_phone text)
returns text
language sql immutable set search_path = ''
as $$
  select case
    when d is null or d = '' then null
    when d like '0%' then '972' || substr(d, 2)
    else d
  end
  from (select regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g') as d) s;
$$;

create or replace function private.new_invite_code()
returns text
language sql volatile set search_path = ''
as $$
  -- 16 hex chars = 64 bits of entropy (gen_random_uuid is CSPRNG-backed).
  select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
$$;

-- -----------------------------------------------------------------------------
-- 2. Resident invitations
-- -----------------------------------------------------------------------------

alter table public.apartments
  add column if not exists invite_code text default private.new_invite_code();

update public.apartments set invite_code = null where resident_id is not null;

create unique index if not exists apartments_invite_code_key
  on public.apartments (invite_code) where invite_code is not null;

-- Clear the code as soon as a resident is linked (codes are single-use).
create or replace function private.apartments_invite_trg()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.resident_id is not null then
    new.invite_code := null;
  elsif tg_op = 'UPDATE' and old.resident_id is not null and new.resident_id is null then
    new.invite_code := private.new_invite_code();  -- resident left: re-issue
  elsif new.invite_code is null then
    new.invite_code := private.new_invite_code();
  end if;
  return new;
end;
$$;

drop trigger if exists apartments_invite on public.apartments;
create trigger apartments_invite
  before insert or update of resident_id, invite_code on public.apartments
  for each row execute function private.apartments_invite_trg();

create or replace function public.claim_apartment(p_invite_code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text := upper(trim(coalesce(p_invite_code, '')));
  v_building uuid;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if v_code !~ '^[0-9A-F]{16}$' then
    raise exception 'invalid invite code' using errcode = '22023';
  end if;

  update public.apartments a
     set resident_id = v_uid,
         resident_name = coalesce(a.resident_name, p.full_name)
    from public.profiles p
   where p.id = v_uid
     and a.invite_code = v_code
     and a.resident_id is null
  returning a.building_id into v_building;

  if v_building is null then
    raise exception 'invalid invite code' using errcode = '22023';
  end if;
  return v_building;
end;
$$;

revoke all on function public.claim_apartment(text) from public, anon;
grant execute on function public.claim_apartment(text) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Webhook idempotency ledger
-- -----------------------------------------------------------------------------

create table if not exists public.webhook_events (
  id           bigint generated always as identity primary key,
  provider     text not null check (provider in ('whatsapp', 'payment', 'billing')),
  event_id     text not null check (char_length(event_id) between 1 and 200),
  received_at  timestamptz not null default now(),
  constraint webhook_events_provider_event_key unique (provider, event_id)
);
alter table public.webhook_events enable row level security;
-- No policies: invisible to anon/authenticated. Only service_role (bypassrls).
revoke all on public.webhook_events from anon, authenticated;
create index if not exists webhook_events_received_idx on public.webhook_events (received_at);

-- -----------------------------------------------------------------------------
-- 4. Monthly billing
-- -----------------------------------------------------------------------------

create or replace function private.bill_building(p_building_id uuid, p_month date)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_count integer;
begin
  insert into public.payment_requests (building_id, apartment_id, billing_month, amount)
  select a.building_id, a.id, v_month, coalesce(a.custom_monthly_fee, b.monthly_fee_default)
    from public.apartments a
    join public.buildings b on b.id = a.building_id
   where a.building_id = p_building_id
     and b.subscription_status in ('trial', 'active')
     and coalesce(a.custom_monthly_fee, b.monthly_fee_default) > 0
  on conflict (apartment_id, billing_month) do nothing;
  get diagnostics v_count = row_count;

  -- Earlier unpaid months become overdue.
  update public.payment_requests
     set status = 'overdue'
   where building_id = p_building_id
     and status = 'pending'
     and billing_month < v_month;

  return v_count;
end;
$$;

-- Cron / Edge Function: bill every active building.
create or replace function public.generate_monthly_billing(p_month date default null)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_total integer := 0;
  v_building record;
  v_month date := coalesce(p_month, (now() at time zone 'Asia/Jerusalem')::date);
begin
  for v_building in
    select id from public.buildings where subscription_status in ('trial', 'active')
  loop
    v_total := v_total + private.bill_building(v_building.id, v_month);
  end loop;
  return v_total;
end;
$$;

-- Committee: bill own building on demand (same idempotent logic).
create or replace function public.generate_building_billing(p_building_id uuid, p_month date default null)
returns integer
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_building_staff(p_building_id) then
    raise exception 'only the building committee can generate billing' using errcode = '42501';
  end if;
  return private.bill_building(
    p_building_id, coalesce(p_month, (now() at time zone 'Asia/Jerusalem')::date));
end;
$$;

revoke all on function public.generate_monthly_billing(date) from public, anon, authenticated;
grant execute on function public.generate_monthly_billing(date) to service_role;
revoke all on function public.generate_building_billing(uuid, date) from public, anon;
grant execute on function public.generate_building_billing(uuid, date) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Payment recording (payment webhook)
-- Returns: recorded | duplicate | already_paid | not_found | invalid_status | amount_mismatch
-- -----------------------------------------------------------------------------

create or replace function public.record_payment(
  p_request_id uuid,
  p_external_transaction_id text,
  p_amount numeric
)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_req public.payment_requests%rowtype;
begin
  if p_external_transaction_id is null or char_length(p_external_transaction_id) not between 1 and 200 then
    raise exception 'invalid transaction id' using errcode = '22023';
  end if;

  if exists (select 1 from public.payment_requests
              where external_transaction_id = p_external_transaction_id) then
    return 'duplicate';
  end if;

  -- Row lock serialises concurrent deliveries for the same request.
  select * into v_req from public.payment_requests where id = p_request_id for update;
  if not found then
    return 'not_found';
  end if;
  if v_req.external_transaction_id = p_external_transaction_id then
    return 'duplicate';
  end if;
  if v_req.status = 'paid' then
    return 'already_paid';
  end if;
  if v_req.status = 'cancelled' then
    return 'invalid_status';
  end if;
  if p_amount is null or round(p_amount, 2) <> v_req.amount then
    return 'amount_mismatch';
  end if;

  update public.payment_requests
     set status = 'paid',
         external_transaction_id = p_external_transaction_id
   where id = p_request_id;
  return 'recorded';
end;
$$;

revoke all on function public.record_payment(uuid, text, numeric) from public, anon, authenticated;
grant execute on function public.record_payment(uuid, text, numeric) to service_role;

-- -----------------------------------------------------------------------------
-- 6. WhatsApp: opt-out ("הסר") and sender lookup
-- -----------------------------------------------------------------------------

create or replace function public.whatsapp_opt_out(p_phone text)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_phone text := private.normalize_il_phone(p_phone);
  v_count integer;
begin
  if v_phone is null then
    return 0;
  end if;
  update public.apartments
     set whatsapp_opt_in = false
   where private.normalize_il_phone(resident_phone) = v_phone
     and whatsapp_opt_in;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.whatsapp_lookup(p_phone text)
returns table (apartment_id uuid, building_id uuid, resident_id uuid, resident_name text, apartment_number text)
language sql stable security definer set search_path = ''
as $$
  select a.id, a.building_id, a.resident_id, a.resident_name, a.apartment_number
    from public.apartments a
   where private.normalize_il_phone(a.resident_phone) = private.normalize_il_phone(p_phone)
   order by a.created_at
   limit 5;
$$;

revoke all on function public.whatsapp_opt_out(text) from public, anon, authenticated;
revoke all on function public.whatsapp_lookup(text) from public, anon, authenticated;
grant execute on function public.whatsapp_opt_out(text) to service_role;
grant execute on function public.whatsapp_lookup(text) to service_role;

create index if not exists apartments_norm_phone_idx
  on public.apartments (private.normalize_il_phone(resident_phone))
  where resident_phone is not null;

-- Reminder targets: opted-in residents with an open charge.
create or replace function public.billing_reminder_targets(p_max_reminders integer default 3)
returns table (payment_request_id uuid, phone text, resident_name text, building_name text,
               amount numeric, billing_month date, payment_link text)
language sql stable security definer set search_path = ''
as $$
  select pr.id, private.normalize_il_phone(a.resident_phone), a.resident_name, b.name,
         pr.amount, pr.billing_month, pr.payment_link
    from public.payment_requests pr
    join public.apartments a on a.id = pr.apartment_id
    join public.buildings b on b.id = pr.building_id
   where pr.status in ('pending', 'overdue')
     and pr.reminder_count < p_max_reminders
     and a.whatsapp_opt_in
     and a.whatsapp_consent_at is not null
     and a.resident_phone is not null;
$$;

revoke all on function public.billing_reminder_targets(integer) from public, anon, authenticated;
grant execute on function public.billing_reminder_targets(integer) to service_role;

-- Atomic reminder counter (no read-modify-write in the Edge Function).
create or replace function public.mark_reminder_sent(p_request_id uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.payment_requests set reminder_count = reminder_count + 1 where id = p_request_id;
$$;

revoke all on function public.mark_reminder_sent(uuid) from public, anon, authenticated;
grant execute on function public.mark_reminder_sent(uuid) to service_role;
