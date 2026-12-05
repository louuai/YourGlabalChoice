-- =============================================================================
-- 0001 — EXTENSIONS, ENUMS AND SHARED TRIGGERS
-- =============================================================================
--
-- The vocabulary of the domain. The authorization helpers that every RLS
-- policy depends on live in 0003, because they read public.profiles and a
-- `language sql` function is validated against its references at creation
-- time — defining them here would fail before the tables exist.
--
create extension if not exists "pgcrypto";      -- gen_random_uuid, digest
create extension if not exists "citext";        -- case-insensitive email columns

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------

-- Exactly three application roles. There is deliberately no `superadmin`:
-- an extra tier nobody has specified is an extra tier to get wrong.
create type public.user_role as enum ('admin', 'partner', 'student');

create type public.agency_status as enum ('pending', 'active', 'suspended');

create type public.student_source as enum ('direct', 'agency');

create type public.application_stage as enum (
  'lead',
  'documents_pending',
  'under_review',
  'admitted',
  'letter_issued',
  'visa_processing',
  'arrived',
  'rejected',
  'withdrawn'
);

create type public.document_kind as enum (
  'passport',
  'diploma',
  'transcript',
  'photo',
  'medical_certificate',
  'contract',
  'other'
);

create type public.document_status as enum ('pending', 'approved', 'rejected');

create type public.letter_status as enum ('draft', 'issued', 'revoked');

-- -----------------------------------------------------------------------------
-- Timestamp maintenance
-- -----------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
