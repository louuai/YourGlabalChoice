-- =============================================================================
-- PARTNER SELF-REGISTRATION
-- =============================================================================
--
-- An agency fills in the form on /partners and gets an account that can sign
-- in. It does NOT get access to anything.
--
-- READ THIS BEFORE CHANGING ANYTHING BELOW
-- ----------------------------------------
-- `handle_new_auth_user` carries an explicit, deliberate rule:
--
--     "role = 'student' -- hardcoded. never read from metadata."
--     "no self-service path to `admin` or `partner` exists anywhere."
--
-- That rule exists because Supabase lets the browser choose its own
-- `user_metadata` at signup, so a trigger that copied a role out of it would
-- let a visitor type {"role":"admin"} and take the platform.
--
-- THIS MIGRATION DOES NOT WEAKEN THAT RULE, and the distinction is the whole
-- design:
--
--   * The trigger is untouched. Every signup still lands as `student` with no
--     agency, exactly as before.
--   * This function assigns `partner`, but the role is a STRING LITERAL here,
--     never read from metadata. The applicant cannot ask for a different one.
--   * The agency it creates is `status = 'pending'`, also a literal. And
--     `is_active_partner()` — the helper behind every partner-facing policy —
--     requires `'active'`. So a self-registered partner reads NOTHING: not
--     students, not applications, not even their own agency row. They can sign
--     in and see a "your application is under review" screen. That is all.
--   * It creates a NEW agency and can never attach the caller to an existing
--     one, so nobody can join a real agency's pipeline by registering.
--
-- What an attacker gains by abusing this is therefore: a row in `agencies` with
-- `status = 'pending'`, which an admin sees in the catalogue and ignores. The
-- same exposure as a public contact form.
--
-- The one privileged step — turning `pending` into `active` — remains what it
-- has always been: an authenticated admin, through `agencies_update_admin`.
--
-- WHY THE DRAFT TRAVELS IN user_metadata
-- --------------------------------------
-- When email confirmation is enabled, `auth.signUp()` returns no session, so
-- there is no `auth.uid()` to authorise anything with at that moment. Passing
-- the new user's id as an argument instead would be exactly the trap the
-- auth-helpers migration warns about: a function that can be asked about
-- somebody else's account. So the agency draft rides along in the signup
-- metadata and this function — which takes NO arguments and can only ever act
-- on `auth.uid()` — picks it up on the applicant's first authenticated request.
--
-- The draft is cleared once consumed, so a replay cannot mint a second agency.

create or replace function public.register_partner_agency()
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid       uuid := auth.uid();
  v_draft     jsonb;
  v_profile   public.profiles%rowtype;
  v_agency_id uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = 'insufficient_privilege';
  end if;

  select * into v_profile from public.profiles where id = v_uid;

  -- Only a fresh, unattached account may become a partner this way. An admin
  -- calling this cannot demote themselves into an agency, and an existing
  -- partner cannot mint a second one to escape a suspension.
  if v_profile.id is null
     or v_profile.role <> 'student'
     or v_profile.agency_id is not null then
    return null;
  end if;

  select u.raw_user_meta_data -> 'partner_registration'
    into v_draft
    from auth.users u
   where u.id = v_uid;

  -- No draft means this was an ordinary student signup. Returning null rather
  -- than raising lets the sign-in path call this unconditionally for any
  -- unattached account without treating the common case as an error.
  if v_draft is null or jsonb_typeof(v_draft) <> 'object' then
    return null;
  end if;

  insert into public.agencies (
    name, legal_name, country, contact_email, contact_phone, status, commission_rate
  )
  values (
    btrim(v_draft ->> 'name'),
    btrim(v_draft ->> 'legal_name'),
    upper(btrim(v_draft ->> 'country')),
    nullif(btrim(coalesce(v_draft ->> 'contact_email', '')), ''),
    nullif(btrim(coalesce(v_draft ->> 'contact_phone', '')), ''),
    -- Literals. Not read from the draft, and not parameters.
    'pending',
    0
  )
  returning id into v_agency_id;

  update public.profiles
     set role      = 'partner',
         agency_id = v_agency_id
   where id = v_uid;

  -- Consumed. A replay finds no draft and returns null instead of creating a
  -- second agency for the same account.
  update auth.users
     set raw_user_meta_data = raw_user_meta_data - 'partner_registration'
   where id = v_uid;

  return v_agency_id;
end;
$$;

comment on function public.register_partner_agency() is
  'Self-service partner registration. Takes no arguments and acts only on auth.uid(). Assigns role=partner as a literal and always creates a NEW agency with status=pending, which grants no access until an admin activates it. Never attaches to an existing agency, never reads a role from metadata.';

-- `anon` is deliberately excluded: the caller must be authenticated, because
-- the function has no other way to know who it is acting for.
revoke all on function public.register_partner_agency() from public;
grant execute on function public.register_partner_agency() to authenticated;

-- -----------------------------------------------------------------------------
-- Letting a pending partner see why they cannot see anything
-- -----------------------------------------------------------------------------
--
-- `agencies_select_own` is gated on `is_active_partner()`, so a pending or
-- suspended partner cannot read their own agency row — which is correct for
-- data, and useless for a status screen: the dashboard cannot even tell them
-- the name of the agency they registered.
--
-- Rather than relax that policy (which would hand a suspended agency read
-- access to a table it is meant to be cut off from), this returns the two
-- non-sensitive facts a status screen needs, for the CALLER'S OWN agency only.
-- No commission, no contact details, no other agency, no arguments.
create or replace function public.my_agency_status()
returns table (agency_name text, agency_status public.agency_status)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select a.name, a.status
    from public.profiles p
    join public.agencies a on a.id = p.agency_id
   where p.id = auth.uid()
     and p.role = 'partner';
$$;

comment on function public.my_agency_status() is
  'The caller''s own agency name and status, for the pending/suspended notice. Takes no arguments, returns no commercial or contact fields, and cannot be asked about another agency.';

revoke all on function public.my_agency_status() from public;
grant execute on function public.my_agency_status() to authenticated;
