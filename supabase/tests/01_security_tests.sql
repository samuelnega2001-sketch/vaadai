-- Security & integrity tests for 20261209000001_secure_schema.sql.
-- Run on a database where 00_supabase_stub.sql and the migration were applied.
-- Any failure raises an exception (psql -v ON_ERROR_STOP=1 exits non-zero).
\set ON_ERROR_STOP 1
set client_min_messages = notice;

create schema tests;
grant usage on schema tests to authenticated, anon, service_role;

create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, false);
  perform set_config('request.headers', '{"x-forwarded-for": "203.0.113.7, 10.0.0.1"}', false);
  execute 'set role authenticated';
end $$;

create function tests.expect_fail(p_sql text, p_label text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    raise notice 'PASS  %  [%]', p_label, sqlerrm;
    return;
  end;
  raise exception 'FAIL  %: statement unexpectedly succeeded', p_label;
end $$;

create function tests.rows(p_sql text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end $$;

create function tests.count(p_sql text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute 'select count(*) from (' || p_sql || ') q' into n;
  return n;
end $$;

create function tests.eq(p_actual anyelement, p_expected anyelement, p_label text) returns void
language plpgsql as $$
begin
  if p_actual is distinct from p_expected then
    raise exception 'FAIL  %: expected %, got %', p_label, p_expected, p_actual;
  end if;
  raise notice 'PASS  %', p_label;
end $$;

grant execute on all functions in schema tests to authenticated, anon, service_role;

-- ---------------------------------------------------------------------------
-- Fixtures: users (profiles are created by the auth trigger)
-- ---------------------------------------------------------------------------
insert into auth.users (id, phone, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-00000000000a', '+972501111111', '{"full_name":"מנהל א"}'),
  ('a0000000-0000-0000-0000-00000000000b', '+972502222222', '{"full_name":"גזבר א"}'),
  ('a0000000-0000-0000-0000-00000000000c', '+972503333333', '{"full_name":"דייר א1"}'),
  ('a0000000-0000-0000-0000-00000000000d', '+972504444444', '{"full_name":"דייר א2"}'),
  ('b0000000-0000-0000-0000-00000000000a', '+972505555555', '{"full_name":"מנהל ב"}'),
  ('c0000000-0000-0000-0000-00000000000c', null,            '{"full_name":"זר"}');

select tests.eq((select count(*) from public.profiles), 6::bigint, 'profiles auto-created on signup');

-- Building A by its admin
select tests.login('a0000000-0000-0000-0000-00000000000a');
select tests.expect_fail($$select public.create_building('x','y','z',10,100,'1',false)$$,
  'create_building requires accepting terms');
select set_config('t.ba', public.create_building('בניין א', 'הרצל 1', 'תל אביב', 12, 350, '1', true)::text, false);
insert into public.apartments (building_id, apartment_number, resident_id, resident_name, role)
values (current_setting('t.ba')::uuid, '2', 'a0000000-0000-0000-0000-00000000000b', 'גזבר א', 'treasurer'),
       (current_setting('t.ba')::uuid, '3', 'a0000000-0000-0000-0000-00000000000c', 'דייר א1', 'resident'),
       (current_setting('t.ba')::uuid, '4', 'a0000000-0000-0000-0000-00000000000d', 'דייר א2', 'resident');
reset role;

-- Building B by its admin
select tests.login('b0000000-0000-0000-0000-00000000000a');
select set_config('t.bb', public.create_building('בניין ב', 'ויצמן 5', 'חיפה', 8, 200, '1', true)::text, false);
reset role;

select set_config('t.apt3', (select id::text from public.apartments where apartment_number = '3'), false);
select set_config('t.apt4', (select id::text from public.apartments where apartment_number = '4'), false);
select set_config('t.aptb1', (select id::text from public.apartments where building_id = current_setting('t.bb')::uuid), false);

-- ---------------------------------------------------------------------------
-- Atomic balance: expenses
-- ---------------------------------------------------------------------------
select tests.login('a0000000-0000-0000-0000-00000000000b');  -- treasurer A
insert into public.expenses (building_id, vendor_name, category, amount, description)
values (current_setting('t.ba')::uuid, 'חברת ניקיון', 'cleaning', 500, 'ניקיון חודשי');
select tests.eq((select current_balance from public.buildings where id = current_setting('t.ba')::uuid), -500.00, 'expense insert lowers balance');
update public.expenses set amount = 300 where building_id = current_setting('t.ba')::uuid;
select tests.eq((select current_balance from public.buildings where id = current_setting('t.ba')::uuid), -300.00, 'expense update applies delta');
delete from public.expenses where building_id = current_setting('t.ba')::uuid;
select tests.eq((select current_balance from public.buildings where id = current_setting('t.ba')::uuid), 0.00, 'expense delete restores balance');

-- ---------------------------------------------------------------------------
-- Atomic balance: payments
-- ---------------------------------------------------------------------------
insert into public.payment_requests (building_id, apartment_id, billing_month, amount)
values (current_setting('t.ba')::uuid, current_setting('t.apt3')::uuid, '2026-12-01', 350),
       (current_setting('t.ba')::uuid, current_setting('t.apt4')::uuid, '2026-12-01', 350);
select tests.eq((select current_balance from public.buildings where id = current_setting('t.ba')::uuid), 0.00, 'pending payment does not change balance');
update public.payment_requests set status = 'paid', external_transaction_id = 'TX-1' where apartment_id = current_setting('t.apt3')::uuid;
select tests.eq((select current_balance from public.buildings where id = current_setting('t.ba')::uuid), 350.00, 'paid payment raises balance');
select tests.eq((select paid_at is not null from public.payment_requests where apartment_id = current_setting('t.apt3')::uuid), true, 'paid_at set automatically');
update public.payment_requests set status = 'paid' where apartment_id = current_setting('t.apt3')::uuid;
select tests.eq((select current_balance from public.buildings where id = current_setting('t.ba')::uuid), 350.00, 'paid -> paid is idempotent');
update public.payment_requests set status = 'cancelled' where apartment_id = current_setting('t.apt3')::uuid;
select tests.eq((select current_balance from public.buildings where id = current_setting('t.ba')::uuid), 0.00, 'paid -> cancelled reverses credit');
update public.payment_requests set status = 'paid' where apartment_id = current_setting('t.apt3')::uuid;
select tests.expect_fail($$insert into public.payment_requests (building_id, apartment_id, billing_month, amount)
  values (current_setting('t.ba')::uuid, current_setting('t.apt3')::uuid, '2026-12-01', 350)$$, 'one charge per apartment per month');
select tests.expect_fail($$update public.payment_requests set status = 'paid', external_transaction_id = 'TX-1'
  where apartment_id = current_setting('t.apt4')::uuid$$, 'external_transaction_id is idempotent (unique)');
select tests.expect_fail($$insert into public.payment_requests (building_id, apartment_id, billing_month, amount)
  values (current_setting('t.ba')::uuid, current_setting('t.aptb1')::uuid, '2027-01-01', 1)$$, 'cannot bill an apartment of another building');
select tests.expect_fail($$delete from public.payment_requests$$, 'payment requests cannot be hard-deleted by users');
select tests.expect_fail($$update public.buildings set current_balance = 999999$$, 'current_balance not writable by users');
select tests.expect_fail($$insert into public.buildings (name, address, city, total_apartments) values ('a','b','c',1)$$, 'buildings only via create_building');

-- Role / consent guards
select tests.expect_fail($$update public.apartments set role = 'admin' where apartment_number = '2'
  and building_id = current_setting('t.ba')::uuid$$, 'treasurer cannot promote to admin');
select tests.expect_fail($$update public.apartments set whatsapp_opt_in = true, whatsapp_consent_at = now()
  where id = current_setting('t.apt3')::uuid$$, 'committee cannot opt a resident in to WhatsApp');
insert into public.expenses (building_id, vendor_name, amount) values (current_setting('t.ba')::uuid, 'חשמל', 120);
select tests.expect_fail($$update public.expenses set building_id = current_setting('t.bb')::uuid$$, 'expense cannot move to another building');
reset role;

-- ---------------------------------------------------------------------------
-- Resident (read-only, own data only)
-- ---------------------------------------------------------------------------
select tests.login('a0000000-0000-0000-0000-00000000000c');
select tests.eq(tests.count('select * from public.buildings'), 1::bigint, 'resident sees own building only');
select tests.eq(tests.count('select * from public.expenses'), 1::bigint, 'resident sees building expenses (transparency)');
select tests.eq(tests.count('select * from public.payment_requests'), 1::bigint, 'resident sees only own payment request');
select tests.eq(tests.count('select * from public.apartments'), 1::bigint, 'resident sees only own apartment (no neighbour PII)');
select tests.eq(tests.count($$select * from public.profiles where id <> 'a0000000-0000-0000-0000-00000000000c'$$), 0::bigint, 'resident cannot read other profiles');
select tests.expect_fail($$insert into public.expenses (building_id, vendor_name, amount) values (current_setting('t.ba')::uuid, 'x', 1)$$, 'resident cannot add expense');
select tests.eq(tests.rows($$update public.expenses set amount = 1$$), 0::bigint, 'resident cannot edit expenses');
select tests.eq(tests.rows($$delete from public.expenses$$), 0::bigint, 'resident cannot delete expenses');
select tests.eq(tests.rows($$update public.buildings set name = 'hacked'$$), 0::bigint, 'resident cannot edit building');
select tests.eq(tests.rows($$update public.payment_requests set status = 'paid'$$), 0::bigint, 'resident cannot mark payments paid');
select public.set_whatsapp_consent(current_setting('t.apt3')::uuid, true);
select tests.eq((select whatsapp_opt_in and whatsapp_consent_at is not null from public.apartments where id = current_setting('t.apt3')::uuid), true, 'resident can opt in with timestamped consent');
select public.set_whatsapp_consent(current_setting('t.apt3')::uuid, false);
select tests.eq((select whatsapp_opt_in from public.apartments where id = current_setting('t.apt3')::uuid), false, 'resident can opt out (הסר)');
select tests.expect_fail($$select public.set_whatsapp_consent(current_setting('t.apt4')::uuid, true)$$, 'resident cannot consent for a neighbour');
insert into public.maintenance_tickets (building_id, title, urgency) values (current_setting('t.ba')::uuid, 'נזילה בחדר מדרגות', 'high');
select tests.eq(tests.count('select * from public.maintenance_tickets'), 1::bigint, 'resident can open a ticket');
select tests.eq(tests.count('select * from public.audit_logs') > 0, true, 'resident can read building audit log');
reset role;

-- ---------------------------------------------------------------------------
-- Cross-tenant isolation (admin of building B)
-- ---------------------------------------------------------------------------
select tests.login('b0000000-0000-0000-0000-00000000000a');
select tests.eq(tests.count($$select * from public.buildings where id = current_setting('t.ba')::uuid$$), 0::bigint, 'B cannot see building A');
select tests.eq(tests.count('select * from public.expenses'), 0::bigint, 'B cannot see A expenses');
select tests.eq(tests.count('select * from public.payment_requests'), 0::bigint, 'B cannot see A payments');
select tests.eq(tests.count($$select * from public.apartments where building_id = current_setting('t.ba')::uuid$$), 0::bigint, 'B cannot see A apartments');
select tests.eq(tests.count($$select * from public.audit_logs where building_id = current_setting('t.ba')::uuid$$), 0::bigint, 'B cannot see A audit log');
select tests.eq(tests.count('select * from public.maintenance_tickets'), 0::bigint, 'B cannot see A tickets');
select tests.expect_fail($$insert into public.expenses (building_id, vendor_name, amount) values (current_setting('t.ba')::uuid, 'x', 1)$$, 'B cannot write expenses into A');
select tests.eq(tests.rows($$update public.buildings set name = 'x' where id = current_setting('t.ba')::uuid$$), 0::bigint, 'B cannot edit building A');
select tests.expect_fail($$insert into public.apartments (building_id, apartment_number, resident_id, role)
  values (current_setting('t.ba')::uuid, '99', 'b0000000-0000-0000-0000-00000000000a', 'resident')$$, 'B cannot join building A');
reset role;

-- Outsider and anon
select tests.login('c0000000-0000-0000-0000-00000000000c');
select tests.eq(tests.count('select * from public.buildings'), 0::bigint, 'outsider sees no buildings');
select tests.eq(tests.count('select * from public.audit_logs'), 0::bigint, 'outsider sees no audit logs');
reset role;
set role anon;
select tests.expect_fail('select * from public.buildings', 'anon has no table access');
select tests.expect_fail($$select public.create_building('a','b','c',1,1,'1',true)$$, 'anon cannot call create_building');
reset role;

-- ---------------------------------------------------------------------------
-- Audit log immutability and content
-- ---------------------------------------------------------------------------
select tests.eq((select count(*) from public.audit_logs where table_name = 'payment_requests' and action_type = 'UPDATE') >= 4, true, 'payment status changes audited');
select tests.eq((select count(*) from public.audit_logs where table_name = 'expenses' and action_type = 'DELETE'), 1::bigint, 'expense delete audited');
select tests.eq((select host(ip_address) from public.audit_logs where table_name = 'expenses' order by id limit 1), '203.0.113.7', 'client IP captured from x-forwarded-for');
select tests.eq((select actor_id from public.audit_logs where table_name = 'expenses' order by id limit 1), 'a0000000-0000-0000-0000-00000000000b'::uuid, 'actor captured');

select tests.login('a0000000-0000-0000-0000-00000000000a');  -- even the admin
select tests.expect_fail('update public.audit_logs set action_type = $$INSERT$$', 'admin cannot UPDATE audit_logs');
select tests.expect_fail('delete from public.audit_logs', 'admin cannot DELETE audit_logs');
select tests.expect_fail($$insert into public.audit_logs (action_type, table_name) values ('INSERT', 'fake')$$, 'admin cannot forge audit entries');
reset role;
set role service_role;
select tests.expect_fail('update public.audit_logs set action_type = $$INSERT$$', 'service_role cannot UPDATE audit_logs');
select tests.expect_fail('delete from public.audit_logs', 'service_role cannot DELETE audit_logs');
reset role;
select tests.expect_fail('delete from public.audit_logs', 'table owner cannot DELETE audit_logs (trigger)');
select tests.expect_fail('truncate public.audit_logs', 'table owner cannot TRUNCATE audit_logs');

-- Admin guards
select tests.login('a0000000-0000-0000-0000-00000000000a');
select tests.expect_fail($$update public.apartments set role = 'resident' where apartment_number = '1'
  and building_id = current_setting('t.ba')::uuid$$, 'last admin cannot be demoted');
update public.apartments set role = 'admin' where apartment_number = '2' and building_id = current_setting('t.ba')::uuid;
select tests.eq((select role from public.apartments where apartment_number = '2' and building_id = current_setting('t.ba')::uuid), 'admin', 'admin can promote');
select tests.expect_fail('update public.buildings set subscription_status = $$active$$', 'subscription_status not user-writable');
update public.buildings set monthly_fee_default = 400 where id = current_setting('t.ba')::uuid;
reset role;
select tests.eq((select count(*) from public.audit_logs where table_name = 'buildings'), 1::bigint, 'fee change audited');

-- ---------------------------------------------------------------------------
-- Vendors: commission hidden
-- ---------------------------------------------------------------------------
insert into public.vetted_vendors (company_name, category, service_cities, commission_rate, rating, is_active)
values ('אינסטלטור בע"מ', 'plumbing', '{תל אביב}', 0.1, 4.8, true), ('לא פעיל', 'plumbing', '{}', 0.1, 1, false);
select tests.login('a0000000-0000-0000-0000-00000000000c');
select tests.eq(tests.count('select id, company_name from public.vetted_vendors'), 1::bigint, 'only active vendors visible');
select tests.expect_fail('select commission_rate from public.vetted_vendors', 'commission_rate hidden from users');
select tests.expect_fail($$insert into public.vetted_vendors (company_name, category) values ('x','y')$$, 'users cannot add vendors');
reset role;

-- ---------------------------------------------------------------------------
-- Storage: private receipts bucket
-- ---------------------------------------------------------------------------
select tests.eq((select public from storage.buckets where id = 'receipts'), false, 'receipts bucket is private');
select tests.login('a0000000-0000-0000-0000-00000000000b');  -- treasurer A
insert into storage.objects (bucket_id, name) values ('receipts', current_setting('t.ba') || '/exp1/receipt.jpg');
select tests.expect_fail($$insert into storage.objects (bucket_id, name) values ('receipts', current_setting('t.bb') || '/x/r.jpg')$$, 'staff cannot upload into another building folder');
select tests.expect_fail($$insert into storage.objects (bucket_id, name) values ('receipts', 'not-a-uuid/r.jpg')$$, 'malformed path rejected');
select tests.eq(tests.rows($$delete from storage.objects$$), 0::bigint, 'receipts cannot be deleted');
select tests.eq(tests.rows($$update storage.objects set name = 'x'$$), 0::bigint, 'receipts cannot be replaced');
reset role;
select tests.login('a0000000-0000-0000-0000-00000000000c');  -- resident A
select tests.eq(tests.count('select * from storage.objects'), 1::bigint, 'resident can read own building receipts (for signed URLs)');
select tests.expect_fail($$insert into storage.objects (bucket_id, name) values ('receipts', current_setting('t.ba') || '/x/r.jpg')$$, 'resident cannot upload receipts');
reset role;
select tests.login('b0000000-0000-0000-0000-00000000000a');  -- admin B
select tests.eq(tests.count('select * from storage.objects'), 0::bigint, 'other building cannot read receipts');
reset role;

-- Every public table has RLS enabled
select tests.eq(
  (select count(*) from pg_tables where schemaname = 'public' and not rowsecurity), 0::bigint,
  'RLS enabled on every public table');

\echo ALL SECURITY TESTS PASSED
