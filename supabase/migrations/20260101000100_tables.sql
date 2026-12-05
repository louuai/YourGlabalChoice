-- =============================================================================
-- 0002 — TABLES
-- =============================================================================
--
-- Constraint philosophy: anything the application "must" guarantee is a CHECK
-- or a FOREIGN KEY here rather than a rule in TypeScript. Application code is
-- one bug away from being wrong; the database is not optional.

-- -----------------------------------------------------------------------------
-- agencies
-- -----------------------------------------------------------------------------
create table public.agencies (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null check (length(btrim(name)) between 2 and 120),
  legal_name         text not null check (length(btrim(legal_name)) between 2 and 160),
  country            text not null check (country ~ '^[A-Z]{2}$'),   -- ISO 3166-1 alpha-2
  contact_email      citext,
  contact_phone      text,
  status             public.agency_status not null default 'pending',
  -- Commission is agency-confidential. It is never exposed to partner users;
  -- see the column-level grant in the RLS migration.
  commission_rate    numeric(5,4) not null default 0
                       check (commission_rate >= 0 and commission_rate <= 1),
  contract_signed_at timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- profiles — application identity, and the authoritative source of role
-- -----------------------------------------------------------------------------
create table public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  full_name  text check (full_name is null or length(btrim(full_name)) between 2 and 120),
  email      citext not null,
  phone      text,
  avatar_url text,
  -- Defaults to the least-privileged role. A row that somehow gets inserted
  -- without an explicit role must never land on `admin`.
  role       public.user_role not null default 'student',
  agency_id  uuid references public.agencies(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- The role/agency rules from the specification, enforced by the database:
  --   admin   -> never attached to an agency
  --   partner -> must be attached to an agency
  --   student -> may be either (direct, or agency-referred)
  constraint profiles_role_agency_ck check (
    (role = 'admin'   and agency_id is null) or
    (role = 'partner' and agency_id is not null) or
    (role = 'student')
  )
);

create index profiles_agency_id_idx on public.profiles (agency_id) where agency_id is not null;
create index profiles_role_idx on public.profiles (role);

-- -----------------------------------------------------------------------------
-- programs
-- -----------------------------------------------------------------------------
create table public.programs (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (length(btrim(name)) between 2 and 120),
  slug           text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  degree         text,
  description    text,
  duration_years numeric(3,1) check (duration_years is null or (duration_years > 0 and duration_years <= 12)),
  language       text,
  -- Nothing is published until somebody deliberately publishes it. This mirrors
  -- the frontend's claim-verification model: unverified program data must not
  -- surface, and the default has to be the safe one.
  is_active      boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- students
-- -----------------------------------------------------------------------------
create table public.students (
  id              uuid primary key default gen_random_uuid(),
  -- Null until the student has an account. A lead captured by an agency has a
  -- student row long before it has a login.
  profile_id      uuid unique references public.profiles(id) on delete set null,
  full_name       text not null check (length(btrim(full_name)) between 2 and 120),
  email           citext not null,
  phone           text,
  nationality     text check (nationality is null or nationality ~ '^[A-Z]{2}$'),
  date_of_birth   date check (date_of_birth is null or date_of_birth < current_date),
  -- Sensitive personal data. Never selected into list views; see the read
  -- helper in the data-access layer.
  passport_number text,
  source          public.student_source not null,
  agency_id       uuid references public.agencies(id) on delete restrict,
  status          public.application_stage not null default 'lead',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  -- The source/agency invariant. Without this a row could claim `direct` while
  -- carrying an agency_id, and every ownership policy downstream would be
  -- reasoning about a contradiction.
  constraint students_source_agency_ck check (
    (source = 'direct' and agency_id is null) or
    (source = 'agency' and agency_id is not null)
  )
);

create index students_agency_id_idx on public.students (agency_id) where agency_id is not null;
create index students_profile_id_idx on public.students (profile_id) where profile_id is not null;
create index students_status_idx on public.students (status);

-- -----------------------------------------------------------------------------
-- applications
-- -----------------------------------------------------------------------------
create table public.applications (
  id           uuid primary key default gen_random_uuid(),
  -- Generated by a database default (see the next migration), never by the
  -- client. A client-chosen reference is a client-chosen collision.
  reference    text not null unique,
  student_id   uuid not null references public.students(id) on delete cascade,
  program_id   uuid references public.programs(id) on delete restrict,
  stage        public.application_stage not null default 'lead',
  submitted_at timestamptz,
  decided_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index applications_student_id_idx on public.applications (student_id);
create index applications_stage_idx on public.applications (stage);

-- -----------------------------------------------------------------------------
-- application_events — the timeline, append-only by policy
-- -----------------------------------------------------------------------------
create table public.application_events (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  stage          public.application_stage not null,
  note           text check (note is null or length(note) <= 2000),
  -- Nullable so the row survives the actor's account being deleted. History
  -- that disappears when someone leaves is not history.
  actor_id       uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now()
);

create index application_events_application_id_idx
  on public.application_events (application_id, created_at desc);

-- -----------------------------------------------------------------------------
-- documents
-- -----------------------------------------------------------------------------
create table public.documents (
  id               uuid primary key default gen_random_uuid(),
  student_id       uuid not null references public.students(id) on delete cascade,
  application_id   uuid references public.applications(id) on delete set null,
  kind             public.document_kind not null,
  status           public.document_status not null default 'pending',
  -- An object key inside a PRIVATE bucket, never a URL. Anything that looks
  -- like a URL here means somebody has made the bucket public.
  storage_path     text not null unique
                     check (storage_path !~* '^https?://'),
  file_name        text not null,
  size_bytes       bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  mime_type        text not null check (
                     mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
                   ),
  uploaded_by      uuid references public.profiles(id) on delete set null,
  reviewed_by      uuid references public.profiles(id) on delete set null,
  rejection_reason text check (rejection_reason is null or length(rejection_reason) <= 500),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  -- A rejection without a reason is an unanswerable email to support.
  constraint documents_rejection_reason_ck check (
    status <> 'rejected' or (rejection_reason is not null and length(btrim(rejection_reason)) > 0)
  )
);

create index documents_student_id_idx on public.documents (student_id);
create index documents_status_idx on public.documents (status);

-- -----------------------------------------------------------------------------
-- admission_letters
-- -----------------------------------------------------------------------------
create table public.admission_letters (
  id             uuid primary key default gen_random_uuid(),
  reference      text not null unique,
  student_id     uuid not null references public.students(id) on delete restrict,
  application_id uuid not null references public.applications(id) on delete restrict,
  program_id     uuid references public.programs(id) on delete restrict,
  academic_year  text check (academic_year is null or academic_year ~ '^\d{4}/\d{4}$'),
  status         public.letter_status not null default 'draft',
  issued_at      timestamptz,
  revoked_at     timestamptz,
  -- Private storage object key. Same rule as documents.
  pdf_path       text check (pdf_path is null or pdf_path !~* '^https?://'),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),

  -- Status and timestamps must agree, or the public verification endpoint
  -- would have to guess which one to believe.
  constraint letters_status_timestamps_ck check (
    (status = 'draft'   and issued_at is null and revoked_at is null) or
    (status = 'issued'  and issued_at is not null and revoked_at is null) or
    (status = 'revoked' and issued_at is not null and revoked_at is not null)
  )
);

create index admission_letters_student_id_idx on public.admission_letters (student_id);

-- -----------------------------------------------------------------------------
-- verification_tokens — the QR foundation
-- -----------------------------------------------------------------------------
--
-- Only the HASH is stored. The raw token exists exactly once, in the URL
-- printed on the letter. A database dump therefore does not let an attacker
-- forge a working verification link, exactly as with password hashes.
--
-- The token is opaque: it carries no student identity, no letter id, nothing
-- derivable. It is a random string that happens to index one row.
create table public.verification_tokens (
  id         uuid primary key default gen_random_uuid(),
  letter_id  uuid not null references public.admission_letters(id) on delete cascade,
  -- SHA-256 of the raw token, hex encoded. Unique so a lookup is a single
  -- index probe and a duplicate token can never be issued.
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index verification_tokens_letter_id_idx on public.verification_tokens (letter_id);

-- -----------------------------------------------------------------------------
-- audit_logs
-- -----------------------------------------------------------------------------
create table public.audit_logs (
  id          uuid primary key default gen_random_uuid(),
  actor_id    uuid references public.profiles(id) on delete set null,
  action      text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),  -- e.g. letter.issued
  entity_type text not null,
  entity_id   uuid,
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id, created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);

-- -----------------------------------------------------------------------------
-- updated_at triggers
-- -----------------------------------------------------------------------------
create trigger agencies_set_updated_at before update on public.agencies
  for each row execute function public.set_updated_at();
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger programs_set_updated_at before update on public.programs
  for each row execute function public.set_updated_at();
create trigger students_set_updated_at before update on public.students
  for each row execute function public.set_updated_at();
create trigger applications_set_updated_at before update on public.applications
  for each row execute function public.set_updated_at();
create trigger documents_set_updated_at before update on public.documents
  for each row execute function public.set_updated_at();
create trigger admission_letters_set_updated_at before update on public.admission_letters
  for each row execute function public.set_updated_at();
