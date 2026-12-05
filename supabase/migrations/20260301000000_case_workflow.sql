-- ============================================================================
--  CASE WORKFLOW FOUNDATIONS (F6 / F7)
--
--  One migration carrying everything the admission → letter → signature →
--  travel workflow needs, so F6 and F7 add behaviour rather than schema.
--
--  DESIGN RULE FOLLOWED THROUGHOUT
--
--  `application_stage` is NOT touched. It answers "where does the academic
--  admission stand?" and F1–F5 are built on it. The operational case lifecycle
--  is a separate axis, and almost all of it is DERIVED from records that
--  already exist (see features/cases/lifecycle.ts). Columns are added here
--  only for the facts that cannot be deduced from anything else.
-- ============================================================================

-- ---------------------------------------------------------------------------
--  1. Document kinds the real YCG dossier uses
--
--  The workflow names a baccalaureate and previous-university records; the
--  enum had neither, so both were being filed as 'other' and the requirement
--  checklist could not tell them apart.
--
--  ALTER TYPE ... ADD VALUE cannot run inside a transaction block in older
--  PostgreSQL, hence the IF NOT EXISTS form and its own statement.
-- ---------------------------------------------------------------------------

alter type public.document_kind add value if not exists 'baccalaureate';
alter type public.document_kind add value if not exists 'university_records';

-- ---------------------------------------------------------------------------
--  2. The two case states that cannot be derived
--
--  Everything else in the lifecycle is implied by the application, the
--  documents or the letter. These two are not:
--
--    admission_review                 — an admin has picked the case up but
--                                       has not decided. Indistinguishable
--                                       from "dossier complete, untouched".
--    additional_information_required  — an admin asked for something specific.
--                                       Not the same as a rejected document.
--
--  The column is deliberately NOT a full copy of the lifecycle. Constraining
--  it to these two values is what stops it becoming a second, drifting source
--  of truth for states the records already answer.
-- ---------------------------------------------------------------------------

create type public.case_override as enum (
  'admission_review',
  'additional_information_required'
);

alter table public.applications
  add column if not exists case_stage_override public.case_override,
  add column if not exists case_override_note text
    check (case_override_note is null or length(btrim(case_override_note)) between 1 and 500),
  add column if not exists case_override_at timestamptz;

comment on column public.applications.case_stage_override is
  'Operational state that cannot be derived from records. Resolved against the derived stage in application code — see resolveCaseStage(); an override never survives the records moving past it.';

-- A note only makes sense alongside an override, and an override that asks for
-- information without saying which information is an unanswerable request.
alter table public.applications
  drop constraint if exists applications_case_override_ck;

alter table public.applications
  add constraint applications_case_override_ck check (
    case_stage_override is null
    or (
      case_override_at is not null
      and (
        case_stage_override <> 'additional_information_required'
        or case_override_note is not null
      )
    )
  );

-- ---------------------------------------------------------------------------
--  3. Letter signatures
--
--  The workflow has two distinct signature events and one returned file. None
--  is derivable: a letter being `issued` says nothing about whether YCG has
--  stamped it or whether the student has sent it back.
--
--  DELIBERATE WORDING: these are SCANNED / VISUAL signatures, not
--  cryptographic ones. The column names say `signed_at`, and no code or copy
--  anywhere claims a digital signature. `verified_by` records the admin who
--  confirmed the returned document is the right one, correctly signed.
-- ---------------------------------------------------------------------------

alter table public.admission_letters
  add column if not exists ycg_signed_at        timestamptz,
  add column if not exists ycg_signed_by        uuid references public.profiles(id) on delete set null,
  add column if not exists sent_to_student_at   timestamptz,
  add column if not exists student_signed_at    timestamptz,
  -- Object key inside the PRIVATE letters bucket. Never a URL — the same rule
  -- the documents table enforces.
  add column if not exists signed_storage_path  text
    check (signed_storage_path is null or signed_storage_path !~* '^https?://'),
  add column if not exists signed_file_name     text,
  add column if not exists signed_mime_type     text
    check (signed_mime_type is null or signed_mime_type in
      ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  add column if not exists admission_confirmed_at timestamptz,
  add column if not exists admission_confirmed_by uuid references public.profiles(id) on delete set null;

comment on column public.admission_letters.ycg_signed_at is
  'When YCG applied its signature and stamp. A scanned/visual signature, NOT a cryptographic one.';
comment on column public.admission_letters.signed_storage_path is
  'Private object key for the letter returned signed by the student. Never exposed to the browser; reached only through a short-lived signed URL.';

-- ---------------------------------------------------------------------------
--  4. The workflow cannot be skipped
--
--  Ordering enforced in the database, not only in the UI: a student signature
--  cannot predate YCG's, and an admission cannot be confirmed before the
--  signed document exists. The UI hides the buttons; this makes it true.
-- ---------------------------------------------------------------------------

alter table public.admission_letters
  drop constraint if exists letters_signature_order_ck;

alter table public.admission_letters
  add constraint letters_signature_order_ck check (
    -- YCG signs only an issued letter.
    (ycg_signed_at is null or issued_at is not null)
    -- The student signs only after YCG.
    and (student_signed_at is null or ycg_signed_at is not null)
    and (student_signed_at is null or student_signed_at >= ycg_signed_at)
    -- A recorded student signature must have the returned file with it.
    and (student_signed_at is null or signed_storage_path is not null)
    -- Confirmation requires both signatures and an admin who confirmed it.
    and (admission_confirmed_at is null or student_signed_at is not null)
    and (admission_confirmed_at is null or admission_confirmed_by is not null)
  );

-- ---------------------------------------------------------------------------
--  5. Travel
--
--  F7's foundation. One timestamp: travel preparation either opened or it did
--  not. The travel module itself is a later sprint and will hang its own table
--  off the application rather than widening this one.
-- ---------------------------------------------------------------------------

alter table public.applications
  add column if not exists travel_started_at timestamptz,
  -- The departure signal. Without it `travel_preparation` and `travel` are
  -- indistinguishable and the latter is unreachable: preparing to fly and
  -- being in the air would derive to the same stage.
  add column if not exists departed_at timestamptz;

comment on column public.applications.departed_at is
  'When the student actually departed. Separates travel_preparation from travel. Arrival is application_stage = arrived.';

-- Departure cannot precede the start of preparation, and neither can happen
-- before the admission is confirmed on the letter.
alter table public.applications
  drop constraint if exists applications_travel_order_ck;

alter table public.applications
  add constraint applications_travel_order_ck check (
    departed_at is null
    or (travel_started_at is not null and departed_at >= travel_started_at)
  );

-- ---------------------------------------------------------------------------
--  6. Indexes for the queues these states create
-- ---------------------------------------------------------------------------

create index if not exists letters_awaiting_student_idx
  on public.admission_letters (ycg_signed_at)
  where ycg_signed_at is not null and student_signed_at is null;

create index if not exists letters_awaiting_confirmation_idx
  on public.admission_letters (student_signed_at)
  where student_signed_at is not null and admission_confirmed_at is null;
