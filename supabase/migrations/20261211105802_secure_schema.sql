-- =============================================================================
-- VaadAI | Migration 0001: secure multi-tenant schema
-- -----------------------------------------------------------------------------
-- * Strict tenant isolation: every table has RLS, all access is scoped to the
--   buildings the caller belongs to (via apartments.resident_id = auth.uid()).
-- * Residents read; committee members (admin / treasurer) write.
-- * Atomic balance maintenance via triggers (row-locked delta updates).
-- * Append-only audit log for every financial change (Israeli Privacy Law,
--   Amendment 13; legal evidence). No role, including service_role, may
--   UPDATE / DELETE / TRUNCATE it.
-- * Anti-Spam Law s.30A: WhatsApp messaging is opt-in only, with timestamped
--   consent that only the resident (or the opt-out webhook) can grant.
-- * Private "receipts" bucket; files readable only by members of the building
--   whose id is the first path segment. Access via Signed URLs only.
-- =============================================================================

-- Security-definer helpers live in a schema that PostgREST does not expose.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- =============================================================================
-- 1. TABLES
-- =============================================================================

create table public.buildings (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null check (char_length(name) between 1 and 120),
  address              text not null check (char_length(address) between 1 and 200),
  city                 text not null check (char_length(city) between 1 and 80),
  total_apartments     integer not null check (total_apartments between 1 and 2000),
  monthly_fee_default  numeric(12,2) not null default 0 check (monthly_fee_default >= 0),
  -- Maintained ONLY by triggers. Users have no UPDATE grant on this column.
  current_balance      numeric(14,2) not null default 0,
  subscription_status  text not null default 'trial'
                       check (subscription_status in ('trial', 'active', 'past_due', 'cancelled')),
  terms_accepted_at    timestamptz,
  created_at           timestamptz not null default now()
);
comment on column public.buildings.current_balance is
  'Fund balance. Maintained atomically by triggers on expenses and payment_requests. Never write directly.';

create table public.profiles (
  id                  uuid primary key references auth.users (id) on delete cascade,
  full_name           text check (char_length(full_name) <= 120),
  phone               text check (phone ~ '^\+?[0-9]{9,15}$'),
  privacy_consent_at  timestamptz,
  created_at          timestamptz not null default now()
);

create table public.apartments (
  id                   uuid primary key default gen_random_uuid(),
  building_id          uuid not null references public.buildings (id) on delete restrict,
  apartment_number     text not null check (char_length(apartment_number) between 1 and 20),
  floor                smallint check (floor between -10 and 200),
  resident_id          uuid references public.profiles (id) on delete set null,
  resident_name        text check (char_length(resident_name) <= 120),
  resident_phone       text check (resident_phone ~ '^\+?[0-9]{9,15}$'),
  custom_monthly_fee   numeric(12,2) check (custom_monthly_fee >= 0),
  role                 text not null default 'resident'
                       check (role in ('admin', 'treasurer', 'resident')),
  -- Anti-Spam Law s.30A: opt-in only. Default FALSE, consent must be timestamped.
  whatsapp_opt_in      boolean not null default false,
  whatsapp_consent_at  timestamptz,
  created_at           timestamptz not null default now(),
  constraint apartments_building_number_key unique (building_id, apartment_number),
  -- Lets child tables enforce "apartment belongs to the same building".
  constraint apartments_id_building_key unique (id, building_id),
  constraint apartments_whatsapp_consent_chk
    check (not whatsapp_opt_in or whatsapp_consent_at is not null)
);

create table public.payment_requests (
  id                       uuid primary key default gen_random_uuid(),
  building_id              uuid not null references public.buildings (id) on delete restrict,
  apartment_id             uuid not null,
  billing_month            date not null
                           check (billing_month = date_trunc('month', billing_month)::date),
  amount                   numeric(12,2) not null check (amount > 0),
  status                   text not null default 'pending'
                           check (status in ('pending', 'paid', 'overdue', 'cancelled')),
  payment_link             text check (payment_link ~ '^https://'),
  -- Idempotency key from the payment provider: a transaction can be recorded once.
  external_transaction_id  text unique,
  receipt_url              text,
  paid_at                  timestamptz,
  reminder_count           integer not null default 0 check (reminder_count >= 0),
  created_at               timestamptz not null default now(),
  -- Idempotency: one charge per apartment per month.
  constraint payment_requests_apartment_month_key unique (apartment_id, billing_month),
  -- Tenant integrity: the apartment must belong to the same building.
  constraint payment_requests_apartment_fk foreign key (apartment_id, building_id)
    references public.apartments (id, building_id) on delete restrict,
  constraint payment_requests_paid_at_chk check (status <> 'paid' or paid_at is not null)
);

create table public.expenses (
  id                 uuid primary key default gen_random_uuid(),
  building_id        uuid not null references public.buildings (id) on delete restrict,
  uploaded_by        uuid default auth.uid() references public.profiles (id) on delete set null,
  vendor_name        text not null check (char_length(vendor_name) between 1 and 160),
  category           text not null default 'other' check (char_length(category) between 1 and 60),
  amount             numeric(12,2) not null check (amount > 0),
  expense_date       date not null default current_date,
  description        text check (char_length(description) <= 2000),
  -- Storage object path inside the private "receipts" bucket ({building_id}/...),
  -- NOT a public URL. Serve via createSignedUrl().
  receipt_image_url  text,
  is_ai_parsed       boolean not null default false,
  created_at         timestamptz not null default now()
);

create table public.maintenance_tickets (
  id           uuid primary key default gen_random_uuid(),
  building_id  uuid not null references public.buildings (id) on delete restrict,
  reported_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  title        text not null check (char_length(title) between 1 and 160),
  description  text check (char_length(description) <= 4000),
  category     text not null default 'general' check (char_length(category) between 1 and 60),
  urgency      text not null default 'medium'
               check (urgency in ('low', 'medium', 'high', 'critical')),
  status       text not null default 'open'
               check (status in ('open', 'in_progress', 'resolved', 'closed')),
  image_url    text,
  created_at   timestamptz not null default now()
);

create table public.vetted_vendors (
  id               uuid primary key default gen_random_uuid(),
  company_name     text not null check (char_length(company_name) between 1 and 160),
  category         text not null check (char_length(category) between 1 and 60),
  service_cities   text[] not null default '{}',
  phone            text check (phone ~ '^\+?[0-9]{9,15}$'),
  -- Internal business data: hidden from users via column privileges.
  commission_rate  numeric(5,4) check (commission_rate between 0 and 1),
  rating           numeric(2,1) check (rating between 0 and 5),
  is_active        boolean not null default true
);

create table public.audit_logs (
  id           bigint generated always as identity primary key,
  building_id  uuid references public.buildings (id) on delete restrict,
  actor_id     uuid,          -- no FK: the log must outlive the user
  action_type  text not null check (action_type in ('INSERT', 'UPDATE', 'DELETE')),
  table_name   text not null,
  record_id    uuid,
  old_data     jsonb,
  new_data     jsonb,
  ip_address   inet,
  created_at   timestamptz not null default now()
);
comment on table public.audit_logs is
  'Append-only legal audit trail. UPDATE/DELETE/TRUNCATE are blocked for every role.';

-- =============================================================================
-- 2. INDEXES (every FK + hot query paths)
-- =============================================================================

create index apartments_building_id_idx        on public.apartments (building_id);
create index apartments_resident_id_idx        on public.apartments (resident_id);
create index apartments_staff_lookup_idx       on public.apartments (resident_id, building_id, role);
create index payment_requests_building_idx     on public.payment_requests (building_id, status, billing_month);
create index payment_requests_apartment_idx    on public.payment_requests (apartment_id, building_id);
create index expenses_building_date_idx        on public.expenses (building_id, expense_date desc);
create index expenses_uploaded_by_idx          on public.expenses (uploaded_by);
create index maintenance_tickets_building_idx  on public.maintenance_tickets (building_id, status);
create index maintenance_tickets_reporter_idx  on public.maintenance_tickets (reported_by);
create index vetted_vendors_cities_idx         on public.vetted_vendors using gin (service_cities);
create index vetted_vendors_category_idx       on public.vetted_vendors (category) where is_active;
create index audit_logs_building_created_idx   on public.audit_logs (building_id, created_at desc);
create index audit_logs_record_idx             on public.audit_logs (table_name, record_id);

-- =============================================================================
-- 3. MEMBERSHIP HELPERS (security definer, locked search_path, not exposed)
-- =============================================================================

create or replace function private.is_building_member(p_building_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.apartments a
    where a.building_id = p_building_id
      and a.resident_id = (select auth.uid())
  );
$$;

create or replace function private.is_building_staff(p_building_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.apartments a
    where a.building_id = p_building_id
      and a.resident_id = (select auth.uid())
      and a.role in ('admin', 'treasurer')
  );
$$;

create or replace function private.is_building_admin(p_building_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.apartments a
    where a.building_id = p_building_id
      and a.resident_id = (select auth.uid())
      and a.role = 'admin'
  );
$$;

create or replace function private.is_apartment_resident(p_apartment_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.apartments a
    where a.id = p_apartment_id
      and a.resident_id = (select auth.uid())
  );
$$;

-- True when the caller is staff in a building where p_profile_id lives.
create or replace function private.is_staff_of_profile(p_profile_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.apartments mine
    join public.apartments theirs on theirs.building_id = mine.building_id
    where mine.resident_id = (select auth.uid())
      and mine.role in ('admin', 'treasurer')
      and theirs.resident_id = p_profile_id
  );
$$;

-- Safe uuid cast for storage paths (malformed input -> NULL, never an error).
create or replace function private.try_uuid(p_text text)
returns uuid
language plpgsql immutable set search_path = ''
as $$
begin
  return p_text::uuid;
exception when others then
  return null;
end;
$$;

-- Client IP from PostgREST request headers (NULL for direct DB connections).
create or replace function private.request_ip()
returns inet
language plpgsql stable set search_path = ''
as $$
declare
  v_headers jsonb;
  v_raw     text;
begin
  v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
  v_raw := coalesce(
    v_headers ->> 'cf-connecting-ip',
    split_part(v_headers ->> 'x-forwarded-for', ',', 1),
    v_headers ->> 'x-real-ip'
  );
  return nullif(trim(v_raw), '')::inet;
exception when others then
  return null;
end;
$$;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated, service_role;

-- =============================================================================
-- 4. ATOMIC BALANCE TRIGGERS
--    A single "UPDATE ... SET current_balance = current_balance + delta" takes a
--    row lock on the building, so concurrent writers serialise correctly and
--    the balance can never drift (no read-modify-write in the app).
-- =============================================================================

create or replace function private.apply_balance_delta(p_building_id uuid, p_delta numeric)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_delta is null or p_delta = 0 then
    return;
  end if;
  update public.buildings
     set current_balance = current_balance + p_delta
   where id = p_building_id;
end;
$$;

-- Expenses reduce the balance.
create or replace function private.expenses_balance_trg()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.apply_balance_delta(new.building_id, -new.amount);
  elsif tg_op = 'UPDATE' then
    perform private.apply_balance_delta(new.building_id, old.amount - new.amount);
  elsif tg_op = 'DELETE' then
    perform private.apply_balance_delta(old.building_id, old.amount);
  end if;
  return null;
end;
$$;

create trigger expenses_balance
  after insert or update of amount or delete on public.expenses
  for each row execute function private.expenses_balance_trg();

-- Payments increase the balance only while status = 'paid'. Moving out of
-- 'paid' (e.g. refund / cancellation) reverses the credit; changing the amount
-- of a paid request applies the difference.
create or replace function private.payment_requests_balance_trg()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_old numeric := 0;
  v_new numeric := 0;
begin
  if tg_op in ('UPDATE', 'DELETE') and old.status = 'paid' then
    v_old := old.amount;
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.status = 'paid' then
    v_new := new.amount;
  end if;
  perform private.apply_balance_delta(
    case when tg_op = 'DELETE' then old.building_id else new.building_id end,
    v_new - v_old
  );
  return null;
end;
$$;

create trigger payment_requests_balance
  after insert or update of status, amount or delete on public.payment_requests
  for each row execute function private.payment_requests_balance_trg();

-- Keep paid_at consistent with status.
create or replace function private.payment_requests_paid_at_trg()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.status = 'paid' and new.paid_at is null then
    new.paid_at := now();
  elsif new.status <> 'paid' then
    new.paid_at := null;
  end if;
  return new;
end;
$$;

create trigger payment_requests_paid_at
  before insert or update of status, paid_at on public.payment_requests
  for each row execute function private.payment_requests_paid_at_trg();

-- =============================================================================
-- 5. INTEGRITY GUARDS
-- =============================================================================

-- Rows can never be moved between buildings (closes a cross-tenant loophole).
create or replace function private.forbid_building_change_trg()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.building_id is distinct from old.building_id then
    raise exception 'building_id is immutable on %', tg_table_name
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger apartments_building_immutable
  before update of building_id on public.apartments
  for each row execute function private.forbid_building_change_trg();
create trigger payment_requests_building_immutable
  before update of building_id on public.payment_requests
  for each row execute function private.forbid_building_change_trg();
create trigger expenses_building_immutable
  before update of building_id on public.expenses
  for each row execute function private.forbid_building_change_trg();
create trigger maintenance_tickets_building_immutable
  before update of building_id on public.maintenance_tickets
  for each row execute function private.forbid_building_change_trg();

create or replace function private.payment_requests_apartment_immutable_trg()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.apartment_id is distinct from old.apartment_id then
    raise exception 'apartment_id is immutable on payment_requests' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger payment_requests_apartment_immutable
  before update of apartment_id on public.payment_requests
  for each row execute function private.payment_requests_apartment_immutable_trg();

-- Apartment guards (apply to signed-in users; service_role / webhooks have uid NULL):
--  * only an admin may grant or change committee roles;
--  * a building can never be left without an admin;
--  * only the resident themself may opt IN to WhatsApp (anyone may opt them out).
create or replace function private.apartments_guard_trg()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_building uuid := coalesce(new.building_id, old.building_id);
begin
  if v_uid is not null then
    -- Role changes require admin.
    if (tg_op = 'INSERT' and new.role <> 'resident')
       or (tg_op = 'UPDATE' and new.role is distinct from old.role) then
      -- Bootstrap: the first admin of a brand-new building (created via
      -- public.create_building) is allowed; afterwards only admins may.
      if exists (
           select 1 from public.apartments a
           where a.building_id = v_building and a.role = 'admin' and a.resident_id is not null
         )
         and not private.is_building_admin(v_building) then
        raise exception 'only a building admin can assign committee roles'
          using errcode = '42501';
      end if;
    end if;

    -- WhatsApp opt-in only by the resident.
    if tg_op in ('INSERT', 'UPDATE') and new.whatsapp_opt_in
       and (tg_op = 'INSERT' or not old.whatsapp_opt_in
            or new.whatsapp_consent_at is distinct from old.whatsapp_consent_at)
       and new.resident_id is distinct from v_uid then
      raise exception 'WhatsApp consent can only be given by the resident'
        using errcode = '42501';
    end if;
  end if;

  -- Never leave a building without an admin (service_role may, e.g. for
  -- account deletion requests under the Privacy Law).
  if v_uid is not null and tg_op in ('UPDATE', 'DELETE') and old.role = 'admin'
     and (tg_op = 'DELETE' or new.role <> 'admin' or new.resident_id is distinct from old.resident_id)
     and not exists (
       select 1 from public.apartments a
       where a.building_id = old.building_id and a.role = 'admin'
         and a.resident_id is not null and a.id <> old.id
     ) then
    raise exception 'a building must keep at least one admin' using errcode = '42501';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger apartments_guard
  before insert or update or delete on public.apartments
  for each row execute function private.apartments_guard_trg();

-- =============================================================================
-- 6. AUDIT LOG (append-only)
-- =============================================================================

create or replace function private.audit_trg()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(coalesce(new, old));
begin
  insert into public.audit_logs
    (building_id, actor_id, action_type, table_name, record_id, old_data, new_data, ip_address)
  values (
    case when tg_table_name = 'buildings' then (v_row ->> 'id')::uuid
         else (v_row ->> 'building_id')::uuid end,
    (select auth.uid()),
    tg_op,
    tg_table_name,
    (v_row ->> 'id')::uuid,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end,
    private.request_ip()
  );
  return null;
end;
$$;

create trigger expenses_audit
  after insert or update or delete on public.expenses
  for each row execute function private.audit_trg();
create trigger payment_requests_audit
  after insert or update or delete on public.payment_requests
  for each row execute function private.audit_trg();
-- Fee and role changes are financial / authorisation actions too.
create trigger apartments_audit
  after insert or update or delete on public.apartments
  for each row execute function private.audit_trg();
create trigger buildings_fee_audit
  after update of monthly_fee_default on public.buildings
  for each row when (old.monthly_fee_default is distinct from new.monthly_fee_default)
  execute function private.audit_trg();

-- Block tampering for every role (including service_role). Only a superuser
-- disabling triggers could bypass this, which itself is logged by Postgres.
create or replace function private.audit_logs_immutable_trg()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception 'audit_logs is append-only (% is not allowed)', tg_op
    using errcode = '42501';
end;
$$;

create trigger audit_logs_no_update_delete
  before update or delete on public.audit_logs
  for each row execute function private.audit_logs_immutable_trg();
create trigger audit_logs_no_truncate
  before truncate on public.audit_logs
  for each statement execute function private.audit_logs_immutable_trg();

-- =============================================================================
-- 7. PRIVILEGES (defence in depth under RLS)
-- =============================================================================

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- buildings: no direct INSERT/DELETE; only descriptive columns are updatable.
revoke insert, update, delete, truncate on public.buildings from authenticated;
grant update (name, address, city, total_apartments, monthly_fee_default)
  on public.buildings to authenticated;

-- profiles: created by trigger; user edits own contact/consent fields only.
revoke insert, update, delete, truncate on public.profiles from authenticated;
grant update (full_name, phone, privacy_consent_at) on public.profiles to authenticated;

-- payment_requests: never hard-deleted by users (cancel instead).
revoke delete, truncate on public.payment_requests from authenticated;

-- vetted_vendors: read-only, commission_rate hidden.
revoke all on public.vetted_vendors from authenticated;
grant select (id, company_name, category, service_cities, phone, rating, is_active)
  on public.vetted_vendors to authenticated;

-- audit_logs: read-only for everyone; writes only through the definer trigger.
revoke all on public.audit_logs from authenticated, service_role;
grant select on public.audit_logs to authenticated, service_role;

revoke truncate on all tables in schema public from authenticated;

-- =============================================================================
-- 8. ROW LEVEL SECURITY
-- =============================================================================

alter table public.buildings           enable row level security;
alter table public.profiles            enable row level security;
alter table public.apartments          enable row level security;
alter table public.payment_requests    enable row level security;
alter table public.expenses            enable row level security;
alter table public.maintenance_tickets enable row level security;
alter table public.vetted_vendors      enable row level security;
alter table public.audit_logs          enable row level security;

-- buildings ------------------------------------------------------------------
create policy buildings_select_member on public.buildings
  for select to authenticated
  using (private.is_building_member(id));

create policy buildings_update_staff on public.buildings
  for update to authenticated
  using (private.is_building_staff(id))
  with check (private.is_building_staff(id));

-- profiles -------------------------------------------------------------------
create policy profiles_select_self_or_staff on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or private.is_staff_of_profile(id));

create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- apartments -----------------------------------------------------------------
-- Residents see only their own apartment (neighbours' phones are PII);
-- the committee sees and manages all apartments of its building.
create policy apartments_select_own on public.apartments
  for select to authenticated
  using (resident_id = (select auth.uid()));

create policy apartments_select_staff on public.apartments
  for select to authenticated
  using (private.is_building_staff(building_id));

create policy apartments_insert_staff on public.apartments
  for insert to authenticated
  with check (private.is_building_staff(building_id));

create policy apartments_update_staff on public.apartments
  for update to authenticated
  using (private.is_building_staff(building_id))
  with check (private.is_building_staff(building_id));

create policy apartments_delete_staff on public.apartments
  for delete to authenticated
  using (private.is_building_staff(building_id));

-- payment_requests -----------------------------------------------------------
-- Residents see only their own charges (debts of neighbours are private).
create policy payment_requests_select_own on public.payment_requests
  for select to authenticated
  using (private.is_apartment_resident(apartment_id));

create policy payment_requests_select_staff on public.payment_requests
  for select to authenticated
  using (private.is_building_staff(building_id));

create policy payment_requests_insert_staff on public.payment_requests
  for insert to authenticated
  with check (private.is_building_staff(building_id));

create policy payment_requests_update_staff on public.payment_requests
  for update to authenticated
  using (private.is_building_staff(building_id))
  with check (private.is_building_staff(building_id));

-- expenses -------------------------------------------------------------------
-- Full transparency: every member sees the building's expenses.
create policy expenses_select_member on public.expenses
  for select to authenticated
  using (private.is_building_member(building_id));

create policy expenses_insert_staff on public.expenses
  for insert to authenticated
  with check (
    private.is_building_staff(building_id)
    and uploaded_by = (select auth.uid())
  );

create policy expenses_update_staff on public.expenses
  for update to authenticated
  using (private.is_building_staff(building_id))
  with check (private.is_building_staff(building_id));

create policy expenses_delete_staff on public.expenses
  for delete to authenticated
  using (private.is_building_staff(building_id));

-- maintenance_tickets --------------------------------------------------------
create policy tickets_select_member on public.maintenance_tickets
  for select to authenticated
  using (private.is_building_member(building_id));

create policy tickets_insert_member on public.maintenance_tickets
  for insert to authenticated
  with check (
    private.is_building_member(building_id)
    and reported_by = (select auth.uid())
  );

create policy tickets_update_staff on public.maintenance_tickets
  for update to authenticated
  using (private.is_building_staff(building_id))
  with check (private.is_building_staff(building_id));

create policy tickets_delete_staff on public.maintenance_tickets
  for delete to authenticated
  using (private.is_building_staff(building_id));

-- vetted_vendors -------------------------------------------------------------
create policy vendors_select_active on public.vetted_vendors
  for select to authenticated
  using (is_active);

-- audit_logs -----------------------------------------------------------------
-- SELECT for members of the building. Deliberately NO insert/update/delete policy.
create policy audit_logs_select_member on public.audit_logs
  for select to authenticated
  using (private.is_building_member(building_id));

-- =============================================================================
-- 9. RPC: onboarding & consent (security definer, validated input)
-- =============================================================================

-- Create a profile row for every new auth user.
create or replace function private.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (
    new.id,
    left(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), 120),
    case when new.phone ~ '^\+?[0-9]{9,15}$' then new.phone end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Create a building and make the caller its first admin in one transaction.
create or replace function public.create_building(
  p_name                text,
  p_address             text,
  p_city                text,
  p_total_apartments    integer,
  p_monthly_fee_default numeric,
  p_apartment_number    text,
  p_accept_terms        boolean
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_building_id uuid;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if coalesce(p_accept_terms, false) is false then
    raise exception 'terms of service must be accepted' using errcode = '22023';
  end if;

  insert into public.buildings
    (name, address, city, total_apartments, monthly_fee_default, terms_accepted_at)
  values
    (trim(p_name), trim(p_address), trim(p_city), p_total_apartments,
     coalesce(p_monthly_fee_default, 0), now())
  returning id into v_building_id;

  insert into public.apartments
    (building_id, apartment_number, resident_id, resident_name, resident_phone, role)
  select v_building_id, trim(p_apartment_number), p.id, p.full_name, p.phone, 'admin'
  from public.profiles p
  where p.id = v_uid;

  if not found then
    raise exception 'profile not found for current user' using errcode = 'P0002';
  end if;

  return v_building_id;
end;
$$;

-- Resident grants or withdraws WhatsApp consent for their own apartment.
-- The "הסר" webhook handler calls this logic with the service role instead.
create or replace function public.set_whatsapp_consent(p_apartment_id uuid, p_opt_in boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  update public.apartments
     set whatsapp_opt_in     = p_opt_in,
         whatsapp_consent_at = case when p_opt_in then now() else whatsapp_consent_at end
   where id = p_apartment_id
     and resident_id = v_uid;

  if not found then
    raise exception 'apartment not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.create_building(text, text, text, integer, numeric, text, boolean) from public, anon;
revoke all on function public.set_whatsapp_consent(uuid, boolean) from public, anon;
grant execute on function public.create_building(text, text, text, integer, numeric, text, boolean) to authenticated;
grant execute on function public.set_whatsapp_consent(uuid, boolean) to authenticated;

-- =============================================================================
-- 10. STORAGE: private "receipts" bucket
--     Object path convention: {building_id}/{expense_or_payment_id}/{filename}
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipts', 'receipts', false, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Read (required to create Signed URLs): members of that building only.
create policy receipts_select_member on storage.objects
  for select to authenticated
  using (
    bucket_id = 'receipts'
    and private.is_building_member(private.try_uuid((storage.foldername(name))[1]))
  );

-- Upload: committee only, into its own building's folder.
create policy receipts_insert_staff on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'receipts'
    and private.is_building_staff(private.try_uuid((storage.foldername(name))[1]))
  );

-- No UPDATE / DELETE policies: receipts are legal evidence and cannot be
-- replaced or removed by users (upload with upsert = false).
