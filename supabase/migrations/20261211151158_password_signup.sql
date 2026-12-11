-- Password sign-up without a confirmation email (pre-launch, single user).
--
-- Supabase's built-in mailer is rate limited and the project has no SMTP yet,
-- so confirmation emails block sign-up. GoTrue reloads the user row right after
-- inserting it (signupNewUser -> conn.Reload), so a BEFORE INSERT trigger that
-- marks the email confirmed makes sign-up return a session immediately and
-- skips the confirmation email. This is equivalent to turning off
-- "Confirm email" in the dashboard.
--
-- TODO before public launch: connect SMTP, turn "Confirm email" back on and
-- drop this trigger (drop trigger auto_confirm_email on auth.users).

create or replace function private.auto_confirm_email()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.email is not null and new.email_confirmed_at is null then
    new.email_confirmed_at := now();
  end if;
  return new;
end;
$$;

revoke all on function private.auto_confirm_email() from public, anon, authenticated;

create or replace trigger auto_confirm_email
  before insert on auth.users
  for each row execute function private.auto_confirm_email();
