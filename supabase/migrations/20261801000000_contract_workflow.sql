-- =============================================================================
-- THE CONTRACT WORKFLOW, AND PAYMENT LEAVING THE CASE LIFECYCLE
-- =============================================================================
--
-- The legal flow changed. It is now:
--
--     admission_confirmed
--       -> contract_generated
--       -> contract_ycg_signed
--       -> contract_sent_to_student
--       -> contract_student_signed
--       -> contract_confirmed
--       -> travel_preparation -> travel -> completed
--
-- Payment used to sit immediately after `admission_confirmed` and gate travel.
-- It no longer belongs to the case lifecycle at all; payments become their own
-- feature. This migration therefore does two things and nothing else: it adds
-- the contract's workflow state, and it moves the travel gate off payment and
-- onto the contract.
--
-- NOTHING IS DROPPED. Read that literally:
--
--   · every payment column stays        (`payment_received_at`, `payment_amount`,
--     `payment_currency`, `payment_method`, `payment_recorded_by`,
--     `payment_reference`)
--   · every recorded payment stays      — no UPDATE, no DELETE runs here
--   · `applications_payment_complete_ck` stays, because it keeps those columns
--     coherent and will still be the right rule when payments return as a
--     feature of their own
--   · the payment indexes stay
--
-- The only payment-related change is that `applications_travel_order_ck` stops
-- requiring `payment_received_at`. A case that was paid under the old rules
-- keeps its payment; it simply is not what opens travel any more.
--
-- WHY THESE COLUMNS ARE ON `applications` AND NOT ON A `contracts` TABLE
-- ---------------------------------------------------------------------
-- The admission letter has its own table because it is a DOCUMENT: a
-- reference, a PDF, a verification token, a returned signed copy in storage.
-- The contract will need exactly that too, and when it does it gets
-- `public.contracts`, built the same way `admission_letters` was.
--
-- What this migration adds is not the document. It is the WORKFLOW STATE the
-- case lifecycle reads — the same category of thing as `travel_started_at` and
-- `departed_at`, which `20260301000000_case_workflow.sql` put on `applications`
-- for the same reason and with the same note about a later table.
--
-- Putting five timestamps in a new table today would mean RLS policies, a
-- repository, a projection and a storage path for a document that does not yet
-- exist. When `public.contracts` arrives, these columns move to it and the
-- lifecycle's input names do not change.
--
-- A CHECK constraint on `applications` also cannot see `admission_letters`,
-- which is why the travel gate below is expressed against `contract_confirmed_at`
-- (on this table) rather than against the letter's `admission_confirmed_at`.
-- The "a contract only exists after the admission is confirmed" half of the
-- rule lives in the repositories, where it can read both.

-- ---------------------------------------------------------------------------
--  1. The contract's five states
-- ---------------------------------------------------------------------------

alter table public.applications
  add column if not exists contract_generated_at       timestamptz,
  add column if not exists contract_ycg_signed_at      timestamptz,
  add column if not exists contract_ycg_signed_by      uuid
    references public.profiles(id) on delete set null,
  add column if not exists contract_sent_to_student_at timestamptz,
  add column if not exists contract_student_signed_at  timestamptz,
  add column if not exists contract_confirmed_at       timestamptz,
  add column if not exists contract_confirmed_by       uuid
    references public.profiles(id) on delete set null;

comment on column public.applications.contract_generated_at is
  'When the enrolment contract was produced. First of the five contract workflow states; mirrors admission_letters.issued_at.';
comment on column public.applications.contract_sent_to_student_at is
  'When the YCG-signed contract was released to the student. Separates contract_ycg_signed from contract_sent_to_student — without it the two stages are indistinguishable and the latter is unreachable.';
comment on column public.applications.contract_confirmed_at is
  'When an admin validated the fully signed contract. THE GATE ON TRAVEL: applications_travel_order_ck refuses travel_started_at without it.';

-- ---------------------------------------------------------------------------
--  2. The contract workflow cannot be skipped
--
--  The same ordering rules `letters_signature_order_ck` enforces for the
--  letter, expressed for the contract. The UI hides the buttons; this makes it
--  true against any caller.
-- ---------------------------------------------------------------------------

alter table public.applications
  drop constraint if exists applications_contract_order_ck;

alter table public.applications
  add constraint applications_contract_order_ck check (
    -- YCG signs only a contract that exists.
    (contract_ycg_signed_at is null or contract_generated_at is not null)
    and (contract_ycg_signed_at is null
         or contract_ycg_signed_at >= contract_generated_at)
    -- It is released only after YCG has signed it.
    and (contract_sent_to_student_at is null
         or contract_ycg_signed_at is not null)
    and (contract_sent_to_student_at is null
         or contract_sent_to_student_at >= contract_ycg_signed_at)
    -- The student signs only a contract that reached them.
    and (contract_student_signed_at is null
         or contract_sent_to_student_at is not null)
    and (contract_student_signed_at is null
         or contract_student_signed_at >= contract_sent_to_student_at)
    -- Confirmation requires the student's signature and a named admin.
    and (contract_confirmed_at is null
         or contract_student_signed_at is not null)
    and (contract_confirmed_at is null or contract_confirmed_by is not null)
  );

-- Deliberately VALID, not NOT VALID: every column above is new, so every
-- existing row holds NULL in all of them and satisfies the constraint
-- trivially. There is nothing to grandfather.

-- ---------------------------------------------------------------------------
--  3. Travel is gated on the contract, not on payment
-- ---------------------------------------------------------------------------
--
-- `20261501000000_tuition_and_payment.sql` added `payment_received_at is not
-- null` to this constraint. That clause is removed and replaced by the
-- contract. Everything else about the constraint is unchanged.
--
-- NOT VALID, and this is the backward-compatibility decision of the migration.
-- A case that reached travel under the old rules has `travel_started_at` set
-- and `contract_confirmed_at` null — it was paid, which is what the rules
-- asked for at the time. `NOT VALID` means:
--
--   · existing rows are LEFT ALONE. No scan, no failure, no data touched.
--   · every INSERT and every UPDATE from now on IS checked.
--
-- So a case already in travel stays in travel, and no new case can start
-- travelling without a confirmed contract. Validating it later, once such
-- cases are closed, is `alter table ... validate constraint`.

alter table public.applications
  drop constraint if exists applications_travel_order_ck;

alter table public.applications
  add constraint applications_travel_order_ck check (
    (departed_at is null
     or (travel_started_at is not null and departed_at >= travel_started_at))
    and (travel_started_at is null or contract_confirmed_at is not null)
  ) not valid;

comment on constraint applications_travel_order_ck on public.applications is
  'Travel opens only after the contract is confirmed. NOT VALID: cases that started travelling under the previous payment-gated rule keep their state.';

-- ---------------------------------------------------------------------------
--  4. Indexes for the queues these states create
--
--  The same two queues the letter has: waiting on the student, and waiting on
--  an admin to confirm. Partial, so they stay small.
-- ---------------------------------------------------------------------------

create index if not exists applications_contract_awaiting_student_idx
  on public.applications (contract_sent_to_student_at)
  where contract_sent_to_student_at is not null
    and contract_student_signed_at is null;

create index if not exists applications_contract_awaiting_confirmation_idx
  on public.applications (contract_student_signed_at)
  where contract_student_signed_at is not null
    and contract_confirmed_at is null;

-- ---------------------------------------------------------------------------
--  5. What was NOT done, written down so nobody has to guess
-- ---------------------------------------------------------------------------
--
--   · No payment column dropped, no payment row modified.
--   · `applications_payment_complete_ck` untouched — it still requires the six
--     payment columns to be all-null or all-set, which remains correct.
--   · `applications_awaiting_payment_idx` and `applications_paid_idx`
--     untouched; they will serve the payments feature when it lands.
--   · `public.payment_method` enum untouched.
--   · No `contracts` table. See the header for when it should exist and what
--     moves into it.
