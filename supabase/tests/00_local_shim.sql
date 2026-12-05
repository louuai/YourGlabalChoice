-- =============================================================================
-- LOCAL TEST SHIM — NOT A MIGRATION, NEVER RUN AGAINST SUPABASE
-- =============================================================================
--
-- Supabase provides `auth` and `storage` as managed schemas. To execute the
-- real migrations and genuinely test the RLS policies on a plain PostgreSQL
-- instance, we recreate just enough of them here.
--
-- The important piece is auth.uid(). Supabase derives it from the request's
-- JWT claims, which PostgREST injects as the `request.jwt.claims` GUC. This
-- reproduces that exactly, so a test can impersonate a user with
--     set local request.jwt.claims = '{"sub":"<uuid>"}';
-- and every policy behaves as it will in production.

create schema if not exists auth;
create schema if not exists storage;

-- -----------------------------------------------------------------------------
-- `extensions` — where Supabase installs pgcrypto
-- -----------------------------------------------------------------------------
--
-- `verify_letter()` calls `extensions.digest(...)` to hash a verification
-- token. On Supabase that schema exists and carries pgcrypto; on a plain
-- PostgreSQL instance it does not, so the RLS migration failed to apply and the
-- suite below could never run outside Supabase's own stack.
--
-- Creating it here is what makes `psql -f` against a bare Postgres a genuine
-- test of the real migrations rather than an aspiration.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;

-- Supabase's three API roles.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
end $$;

grant usage on schema auth, storage to anon, authenticated, service_role;

create table if not exists auth.users (
  id                 uuid primary key default gen_random_uuid(),
  email              text unique,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at         timestamptz default now(),
  -- Supabase maintains this on every successful sign-in. `agency_users()`
  -- joins to it because PostgREST cannot expose the `auth` schema, and it is
  -- the one column that tells an admin whether an account is actually in use.
  last_sign_in_at    timestamptz
);

-- Kept idempotent: the shim is re-run against databases created before this
-- column existed.
alter table auth.users add column if not exists last_sign_in_at timestamptz;

-- Identical semantics to Supabase's implementation.
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid;
$$;

create or replace function auth.role()
returns text
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
    'anon'
  );
$$;

-- ---- storage ---------------------------------------------------------------
create table if not exists storage.buckets (
  id                 text primary key,
  name               text not null,
  public             boolean default false,
  file_size_limit    bigint,
  allowed_mime_types text[],
  created_at         timestamptz default now()
);

create table if not exists storage.objects (
  id         uuid primary key default gen_random_uuid(),
  bucket_id  text references storage.buckets(id),
  name       text not null,
  owner      uuid,
  created_at timestamptz default now()
);

alter table storage.objects enable row level security;
alter table storage.objects force row level security;
grant select, insert, update, delete on storage.objects to authenticated;
grant select on storage.objects to anon;

-- Supabase's foldername() returns the directory segments, dropping the
-- filename. For 'student-uuid/doc-uuid/passport.pdf' it returns
-- {student-uuid, doc-uuid}, so element 1 is the owning student.
create or replace function storage.foldername(name text)
returns text[]
language sql
immutable
as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1];
$$;
