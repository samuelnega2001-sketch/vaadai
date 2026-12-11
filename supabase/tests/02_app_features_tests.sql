-- Tests for 20261211000001_app_features.sql. Runs after 01_security_tests.sql
-- (reuses its tests.* helpers) on the same database.
\set ON_ERROR_STOP 1
set client_min_messages = notice;

insert into auth.users (id, phone, raw_user_meta_data) values
  ('d0000000-0000-0000-0000-00000000000a', '+972521111111', '{"full_name":"מנהל ד"}'),
  ('d0000000-0000-0000-0000-00000000000c', null,            '{"full_name":"דייר חדש"}'),
  ('e0000000-0000-0000-0000-00000000000a', null,            '{"full_name":"מנהל ה"}'),
  ('f0000000-0000-0000-0000-00000000000f', null,            '{"full_name":"פורץ"}');

select tests.login('d0000000-0000-0000-0000-00000000000a');
select set_config('t.bd', public.create_building('בניין ד', 'הנביאים 3', 'ירושלים', 4, 300, '1', true)::text, false);
insert into public.apartments (building_id, apartment_number, resident_name, resident_phone, custom_monthly_fee)
values (current_setting('t.bd')::uuid, '2', 'דייר חדש', '0522222222', null),
       (current_setting('t.bd')::uuid, '3', 'דייר פטור', '0523333333', 0);
select tests.eq((select invite_code is null from public.apartments where apartment_number = '1' and building_id = current_setting('t.bd')::uuid), true, 'claimed apartment has no invite code');
select set_config('t.code', (select invite_code from public.apartments where apartment_number = '2' and building_id = current_setting('t.bd')::uuid), false);
select tests.eq(current_setting('t.code') ~ '^[0-9A-F]{16}$', true, 'staff sees a 64-bit invite code');
reset role;

select tests.login('e0000000-0000-0000-0000-00000000000a');
select set_config('t.be', public.create_building('בניין ה', 'יפו 1', 'חיפה', 2, 100, '1', true)::text, false);
reset role;

-- Invitations
select tests.login('d0000000-0000-0000-0000-00000000000c');
select tests.expect_fail($$select public.claim_apartment('0000000000000000')$$, 'wrong invite code rejected');
select tests.expect_fail($$select public.claim_apartment('x'' or 1=1 --')$$, 'malformed invite code rejected');
select tests.eq(public.claim_apartment(lower(current_setting('t.code'))), current_setting('t.bd')::uuid, 'resident claims apartment with invite code');
select tests.eq(tests.count('select * from public.buildings'), 1::bigint, 'claimed resident now sees the building');
select tests.eq((select role from public.apartments where resident_id = 'd0000000-0000-0000-0000-00000000000c'), 'resident', 'claim never grants committee role');
reset role;
select tests.login('f0000000-0000-0000-0000-00000000000f');
select tests.expect_fail(format('select public.claim_apartment(%L)', current_setting('t.code')), 'invite code is single-use');
select tests.eq(tests.count('select * from public.buildings'), 0::bigint, 'failed claim grants nothing');
reset role;

-- Service-only RPCs are closed to users and anon
select tests.login('d0000000-0000-0000-0000-00000000000a');
select tests.expect_fail($$select public.generate_monthly_billing(null)$$, 'admin cannot run global billing');
select tests.expect_fail($$select public.record_payment(gen_random_uuid(), 'X', 1)$$, 'admin cannot call record_payment');
select tests.expect_fail($$select public.whatsapp_opt_out('0521111111')$$, 'users cannot call whatsapp_opt_out');
select tests.expect_fail($$select * from public.whatsapp_lookup('0521111111')$$, 'users cannot call whatsapp_lookup');
select tests.expect_fail($$select * from public.billing_reminder_targets(3)$$, 'users cannot list reminder targets');
select tests.expect_fail($$select public.mark_reminder_sent(gen_random_uuid())$$, 'users cannot call mark_reminder_sent');
select tests.expect_fail('select * from public.webhook_events', 'users cannot read webhook ledger');
select tests.expect_fail(format('select public.generate_building_billing(%L)', current_setting('t.be')), 'admin cannot bill another building');
-- Committee billing for own building
select tests.eq(public.generate_building_billing(current_setting('t.bd')::uuid, '2027-01-15'), 2, 'committee billing: exempt (fee 0) apartment skipped');
select tests.eq(public.generate_building_billing(current_setting('t.bd')::uuid, '2027-01-20'), 0, 'billing is idempotent per month');
reset role;
set role anon;
select tests.expect_fail($$select public.claim_apartment('0000000000000000')$$, 'anon cannot claim');
select tests.expect_fail($$select public.generate_monthly_billing(null)$$, 'anon cannot run billing');
reset role;

-- Service role: global billing + overdue rollover
set role service_role;
select tests.eq(public.generate_monthly_billing('2027-02-03') >= 3, true, 'global billing bills all active buildings');
select tests.eq((select count(*) from public.payment_requests where building_id = current_setting('t.bd')::uuid and billing_month = '2027-01-01' and status = 'overdue'), 2::bigint, 'previous unpaid month becomes overdue');
select tests.eq((select amount from public.payment_requests pr join public.apartments a on a.id = pr.apartment_id where a.building_id = current_setting('t.bd')::uuid and a.apartment_number = '2' and billing_month = '2027-02-01'), 300.00, 'default building fee applied');

-- Payment recording
select set_config('t.req', (select pr.id::text from public.payment_requests pr join public.apartments a on a.id = pr.apartment_id where a.building_id = current_setting('t.bd')::uuid and a.apartment_number = '2' and billing_month = '2027-02-01'), false);
select tests.eq(public.record_payment(current_setting('t.req')::uuid, 'GROW-1', 299), 'amount_mismatch', 'amount mismatch rejected');
select tests.eq(public.record_payment(gen_random_uuid(), 'GROW-0', 300), 'not_found', 'unknown request rejected');
select tests.eq(public.record_payment(current_setting('t.req')::uuid, 'GROW-1', 300), 'recorded', 'payment recorded');
select tests.eq(public.record_payment(current_setting('t.req')::uuid, 'GROW-1', 300), 'duplicate', 'replayed webhook is idempotent');
select tests.eq(public.record_payment(current_setting('t.req')::uuid, 'GROW-2', 300), 'already_paid', 'second transaction for paid request rejected');
select tests.eq((select current_balance from public.buildings where id = current_setting('t.bd')::uuid), 300.00, 'balance credited exactly once');
select tests.eq((select count(*) from public.audit_logs where table_name = 'payment_requests' and record_id = current_setting('t.req')::uuid and action_type = 'UPDATE'), 1::bigint, 'webhook payment audited');

-- Webhook ledger dedup
insert into public.webhook_events (provider, event_id) values ('whatsapp', 'wamid.1');
select tests.expect_fail($$insert into public.webhook_events (provider, event_id) values ('whatsapp', 'wamid.1')$$, 'webhook event processed once');
reset role;

-- WhatsApp: resident consents, then replies הסר
select tests.login('d0000000-0000-0000-0000-00000000000c');
select public.set_whatsapp_consent((select id from public.apartments where resident_id = 'd0000000-0000-0000-0000-00000000000c'), true);
reset role;
set role service_role;
select tests.eq((select count(*) from public.billing_reminder_targets(3)), 1::bigint, 'only opted-in residents get reminders');
select tests.eq((select apartment_number from public.whatsapp_lookup('+972 52-222-2222')), '2', 'lookup normalises phone formats');
select set_config('t.rem', (select payment_request_id::text from public.billing_reminder_targets(3)), false);
select public.mark_reminder_sent(current_setting('t.rem')::uuid);
select public.mark_reminder_sent(current_setting('t.rem')::uuid);
select tests.eq((select reminder_count from public.payment_requests where id = current_setting('t.rem')::uuid), 2, 'reminder counter increments atomically');
select tests.eq(public.whatsapp_opt_out('972522222222'), 1, 'הסר opts the resident out');
select tests.eq(public.whatsapp_opt_out('972522222222'), 0, 'opt-out is idempotent');
select tests.eq((select count(*) from public.billing_reminder_targets(3)), 0::bigint, 'opted-out resident gets no reminders');
reset role;

select tests.eq(
  (select count(*) from pg_tables where schemaname = 'public' and not rowsecurity), 0::bigint,
  'RLS enabled on every public table (incl. webhook_events)');

\echo ALL APP FEATURE TESTS PASSED
