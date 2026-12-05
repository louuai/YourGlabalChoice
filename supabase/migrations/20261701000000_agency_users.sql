-- =============================================================================
-- AGENCY MEMBERSHIP — WHO CAN SIGN IN FOR AN AGENCY
-- =============================================================================
--
-- NO NEW TABLE, AND NO NEW COLUMN. The model already exists:
--
--     profiles.role      = 'partner'
--     profiles.agency_id = <the agency>
--
-- with `profiles_role_agency_ck` enforcing that a partner always has an agency
-- and an admin never does, and `assign_role()` as the ONLY sanctioned way to
-- move a profile between roles — it re-derives the caller's own role from the
-- database, refuses a non-admin, validates the role/agency combination, and
-- writes an audit entry. Slice C adds no second mechanism; it adds the one read
-- that mechanism was missing.
--
-- WHY A FUNCTION AND NOT A POLICY + SELECT
-- ----------------------------------------
-- `profiles_select_admin` and `profiles_select_agency_colleagues` already let
-- the right people read the right rows, so a membership list COULD be a plain
-- PostgREST select. Except for one field: `last_sign_in_at` lives in
-- `auth.users`, which PostgREST does not expose and RLS policies on `profiles`
-- cannot reach.
--
-- "Has this person ever actually signed in, and when?" is the single most
-- useful fact on a user-management screen — it is the difference between an
-- invitation that landed and one that went to a dead mailbox. Without it the
-- screen is a list of names an admin cannot act on.
--
-- So: one SECURITY DEFINER function that joins the two, with the authorization
-- rule written explicitly inside it rather than inherited from a policy that
-- does not govern `auth.users`.
--
-- WHAT IT DOES NOT RETURN: no password hash, no token, no confirmation link, no
-- commission, no other agency. Only who is on this team and whether they are
-- using their account.

create or replace function public.agency_users(p_agency_id uuid)
returns table (
  id              uuid,
  full_name       text,
  email           text,
  phone           text,
  role            public.user_role,
  created_at      timestamptz,
  last_sign_in_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  /**
   * TWO CALLERS, AND NOBODY ELSE.
   *
   * An admin may read any agency's membership. An ACTIVE partner may read
   * their own — `is_active_partner()` requires `agencies.status = 'active'`,
   * so a suspended agency cannot even enumerate its own team, which matches
   * every other partner-facing policy in the system.
   *
   * `p_agency_id` is compared against `current_agency_id()` rather than
   * trusted: a partner passing another agency's id gets the empty set, not
   * that agency's staff list.
   */
  if not (
    public.is_admin()
    or (public.is_active_partner() and p_agency_id = public.current_agency_id())
  ) then
    return;
  end if;

  return query
    select p.id,
           p.full_name,
           p.email::text,
           p.phone,
           p.role,
           p.created_at,
           u.last_sign_in_at
      from public.profiles p
      join auth.users u on u.id = p.id
     where p.agency_id = p_agency_id
     order by p.created_at;
end;
$$;

comment on function public.agency_users(uuid) is
  'Membership of one agency, joined to auth.users for last_sign_in_at (which PostgREST cannot reach). Admin for any agency; an ACTIVE partner for their own only. Returns no credential, token or commercial field.';

revoke all on function public.agency_users(uuid) from public;
grant execute on function public.agency_users(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Finding an account to attach
-- -----------------------------------------------------------------------------
--
-- An admin attaches somebody to an agency by their email address, because that
-- is what they have: the person said "I signed up, add me to Atlas". This
-- resolves the address to an account and reports where it currently sits, so
-- the admin can be warned before moving somebody out of another agency.
--
-- ADMIN ONLY, AND SILENT ON MISS. It returns nothing for an unknown address
-- rather than raising, so it cannot be used to enumerate which addresses have
-- accounts — the same reasoning that makes the sign-in error message vague.
-- Only an admin can call it at all, but the property is worth keeping anyway.
create or replace function public.lookup_user_by_email(p_email text)
returns table (
  id              uuid,
  full_name       text,
  email           text,
  role            public.user_role,
  agency_id       uuid,
  agency_name     text,
  created_at      timestamptz,
  last_sign_in_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    return;
  end if;

  return query
    select p.id,
           p.full_name,
           p.email::text,
           p.role,
           p.agency_id,
           a.name,
           p.created_at,
           u.last_sign_in_at
      from public.profiles p
      join auth.users u on u.id = p.id
      left join public.agencies a on a.id = p.agency_id
     where p.email = lower(btrim(p_email))::citext
     limit 1;
end;
$$;

comment on function public.lookup_user_by_email(text) is
  'Admin-only resolution of an email address to an account, with its current agency, so an admin can be warned before reassigning somebody. Returns nothing for an unknown address rather than raising.';

revoke all on function public.lookup_user_by_email(text) from public;
grant execute on function public.lookup_user_by_email(text) to authenticated;

-- -----------------------------------------------------------------------------
-- Hardening `assign_role` against the one gap it had
-- -----------------------------------------------------------------------------
--
-- `assign_role` already refuses a non-admin, already refuses `partner` without
-- an agency and `admin` with one, and already writes an audit entry. One case
-- it did not cover: attaching a partner to an agency that does not exist.
--
-- Today that fails anyway, on the `profiles_agency_id_fkey` foreign key — but
-- as a raw 23503 with a constraint name in it, which the UI can only render as
-- "something went wrong". Checking it here turns it into a stated rule with a
-- message an admin can act on, and puts the validation next to the other two.
--
-- `create or replace` with a byte-identical signature: the ACL is preserved and
-- PostgREST needs no schema-cache reload.
create or replace function public.assign_role(
  p_user_id   uuid,
  p_role      public.user_role,
  p_agency_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'only an administrator may assign roles'
      using errcode = 'insufficient_privilege';
  end if;

  if p_role = 'partner' and p_agency_id is null then
    raise exception 'a partner must be attached to an agency'
      using errcode = 'check_violation';
  end if;

  if p_role = 'admin' and p_agency_id is not null then
    raise exception 'an administrator must not be attached to an agency'
      using errcode = 'check_violation';
  end if;

  -- NEW: the agency has to exist. Previously this surfaced as a foreign-key
  -- violation, which is correct but unreadable.
  if p_agency_id is not null
     and not exists (select 1 from public.agencies where id = p_agency_id) then
    raise exception 'no such agency'
      using errcode = 'foreign_key_violation';
  end if;

  -- NEW: the account has to exist. Without this, assigning a role to a
  -- nonexistent id updated zero rows and reported success.
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'no such account'
      using errcode = 'no_data_found';
  end if;

  update public.profiles
     set role = p_role,
         agency_id = case when p_role = 'admin' then null else p_agency_id end
   where id = p_user_id;

  perform public.write_audit(
    'profile.role_assigned', 'profile', p_user_id,
    jsonb_build_object('role', p_role, 'agency_id', p_agency_id)
  );
end;
$$;

comment on function public.assign_role(uuid, public.user_role, uuid) is
  'The only supported path to partner/admin. Re-derives the caller''s role from the database; never trusts the request. Validates that the target account and agency both exist, so a bad id is a stated error rather than a raw constraint violation.';
