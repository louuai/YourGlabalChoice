-- =============================================================================
-- IN-APP NOTIFICATIONS
-- =============================================================================
--
-- WHAT THIS IS, AND WHAT IT IS NOT
--
-- `application_events` records what happened to a case. `audit_logs` records
-- who did what. Both are FACTS, kept forever, addressed to nobody. Neither can
-- answer "what is waiting for ME, and have I seen it" — there is no recipient
-- and no read state anywhere in them, and bolting one on would turn an
-- append-only audit trail into mutable per-user state.
--
-- So this is a third thing: a MESSAGE ADDRESSED TO A PERSON. It duplicates no
-- history — it points at the student and the application and lets the existing
-- pages tell the story.
--
-- WHY `type` + `payload` AND NOT `title` + `message`
--
-- The product ships in English, French, Arabic and Russian. A sentence stored
-- in this table would be written in whichever language the trigger happened to
-- speak, would be unreadable to half the users, and would freeze the wording
-- forever — editing a phrase would mean rewriting history. The row therefore
-- carries the FACTS (which type, which student, which document kind, which
-- rejection reason) and the interface renders the sentence from the message
-- catalogue in the reader's own language.
--
-- WHY TRIGGERS RATHER THAN APPLICATION CODE
--
-- A notification written by a Server Action after its mutation has three
-- failure modes: the action forgets, a second code path writes the same row
-- without notifying, or the mutation commits and the notification does not.
-- A trigger has none of them. It runs INSIDE the transaction that made the
-- fact true, so the notification and the fact commit together or not at all,
-- and no future code path can write the fact without it.
--
-- ONE ROW PER RECIPIENT, and deliberately. Read state is personal: one admin
-- opening a notification must not mark it read for the other three. There is
-- no group-recipient model in this schema to reuse, and inventing one would
-- mean a per-user read table anyway — which is this table with extra steps.

-- -----------------------------------------------------------------------------
-- 1. What can be notified
--
-- SIX EVENTS, chosen because a human would act on each one. Deliberately
-- ABSENT: every internal admin step that a partner cannot act on. "An admin
-- opened your student's case" is noise, and a bell that cries wolf is a bell
-- nobody opens.
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'notification_type') then
    create type public.notification_type as enum (
      'application_submitted',      -- → admins: a new case arrived
      'document_uploaded',          -- → admins: a document was added to an open case
      'document_approved',          -- → the agency
      'document_rejected',          -- → the agency: ACTION REQUIRED
      'application_stage_changed',  -- → the agency: a milestone, not every step
      'agency_status_changed'       -- → the agency's own users
    );
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- 2. The table
--
-- `dedupe_key` is the idempotency mechanism, and it is one unique index rather
-- than a framework: every writer names the fact it is announcing
-- ('document_reviewed:<uuid>:rejected'), and a retry of the same fact conflicts
-- with itself instead of arriving twice. A DIFFERENT fact — the same document
-- rejected, fixed, then rejected again — carries a different key and does
-- notify again, which is the correct behaviour and the reason the key names
-- the outcome and not just the row.
-- -----------------------------------------------------------------------------
create table if not exists public.notifications (
  id             uuid primary key default gen_random_uuid(),
  -- CASCADE: a deleted account takes its notifications with it. They are
  -- addressed to that person and mean nothing without them.
  recipient_id   uuid not null references public.profiles(id) on delete cascade,
  type           public.notification_type not null,
  -- The facts the sentence needs, never the sentence. See the header.
  payload        jsonb not null default '{}'::jsonb,
  -- Where clicking it goes. Null for a notification about no particular
  -- student, such as an agency status change.
  student_id     uuid references public.students(id) on delete cascade,
  application_id uuid references public.applications(id) on delete cascade,
  dedupe_key     text not null check (length(dedupe_key) between 3 and 200),
  read_at        timestamptz,
  created_at     timestamptz not null default now()
);

comment on table public.notifications is
  'One message addressed to one person. Not history — application_events and audit_logs hold that. Rows are written only by SECURITY DEFINER triggers; no role has an insert policy.';
comment on column public.notifications.payload is
  'Facts the interface renders a sentence from, in the reader''s language. Never a stored sentence.';
comment on column public.notifications.dedupe_key is
  'Names the fact being announced. A unique index on (recipient_id, dedupe_key) makes a retry idempotent.';

create unique index if not exists notifications_dedupe_idx
  on public.notifications (recipient_id, dedupe_key);

-- The bell reads "my newest" and "how many of mine are unread". Both are this
-- index; the partial one keeps the badge count off the full history.
create index if not exists notifications_recipient_idx
  on public.notifications (recipient_id, created_at desc);
create index if not exists notifications_unread_idx
  on public.notifications (recipient_id)
  where read_at is null;

-- -----------------------------------------------------------------------------
-- 3. Who may read and change one
--
-- STRICTLY THE RECIPIENT. Not their agency, not their colleagues, not an
-- admin: `recipient_id = auth.uid()` and nothing else. That single predicate
-- is what makes every isolation requirement true at once — one agency cannot
-- read another's, a partner cannot read an admin's, and an admin cannot read a
-- partner's, because none of them is the recipient.
--
-- NOTE WHAT IT DOES NOT SAY: it does not call `is_active_partner()`. A
-- suspended agency loses its students, its documents and its applications the
-- moment the status changes — but its users can still read their own
-- notifications, which is precisely what makes "your agency has been
-- suspended" a message they can actually see. Gating this on the status would
-- write that notification and hide it in the same transaction.
--
-- UPDATE IS COLUMN-LIMITED. RLS cannot restrict columns, so the GRANT does:
-- `authenticated` may update `read_at` and nothing else. Without it, marking a
-- notification read would also be permission to rewrite its type and payload.
-- -----------------------------------------------------------------------------
alter table public.notifications enable row level security;
alter table public.notifications force row level security;

drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications
  for select to authenticated
  using (recipient_id = auth.uid());

drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (recipient_id = auth.uid())
  with check (recipient_id = auth.uid());

-- No insert policy and no delete policy, for anybody. A client that could
-- insert here could announce anything to anyone; a client that could delete
-- could hide a rejection from an agency. Both are trigger-only.
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Fan-out helpers
--
-- SECURITY DEFINER because a trigger firing on a partner's insert must be able
-- to write a row addressed to an ADMIN — which that partner may not read, let
-- alone write. The functions take no recipient argument: they derive the
-- audience from the role, so no caller can address a notification to somebody
-- of their choosing.
-- -----------------------------------------------------------------------------
create or replace function public.notify_admins(
  p_type           public.notification_type,
  p_payload        jsonb,
  p_student_id     uuid,
  p_application_id uuid,
  p_dedupe_key     text
)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.notifications
    (recipient_id, type, payload, student_id, application_id, dedupe_key)
  select p.id, p_type, coalesce(p_payload, '{}'::jsonb), p_student_id, p_application_id, p_dedupe_key
    from public.profiles p
   where p.role = 'admin'
  on conflict (recipient_id, dedupe_key) do nothing;
$$;

create or replace function public.notify_agency(
  p_agency_id      uuid,
  p_type           public.notification_type,
  p_payload        jsonb,
  p_student_id     uuid,
  p_application_id uuid,
  p_dedupe_key     text
)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  -- Every partner user of that agency, whatever the agency's status. A
  -- suspended agency still gets told it was suspended.
  insert into public.notifications
    (recipient_id, type, payload, student_id, application_id, dedupe_key)
  select p.id, p_type, coalesce(p_payload, '{}'::jsonb), p_student_id, p_application_id, p_dedupe_key
    from public.profiles p
   where p.role = 'partner'
     and p.agency_id = p_agency_id
     and p_agency_id is not null
  on conflict (recipient_id, dedupe_key) do nothing;
$$;

revoke all on function public.notify_admins(public.notification_type, jsonb, uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.notify_agency(uuid, public.notification_type, jsonb, uuid, uuid, text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. A new case arrived  →  the admins
--
-- Fires for BOTH intake paths, because both end in the same insert: the
-- anonymous applicant on /apply and the agency filing from its dashboard. The
-- payload records which, so the admin reads "a new application" or "Agency A
-- filed a student" without this trigger having to know anything about
-- `submit_application` or `submit_partner_application`.
-- -----------------------------------------------------------------------------
create or replace function public.notify_application_submitted()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_student record;
  v_agency  text;
begin
  select s.full_name, s.source, s.agency_id into v_student
    from public.students s where s.id = new.student_id;

  if v_student is null then return new; end if;

  select a.name into v_agency from public.agencies a where a.id = v_student.agency_id;

  perform public.notify_admins(
    'application_submitted',
    jsonb_build_object(
      'studentName', v_student.full_name,
      'reference',   new.reference,
      'source',      v_student.source,
      'agencyName',  v_agency
    ),
    new.student_id,
    new.id,
    'application_submitted:' || new.id::text
  );
  return new;
end;
$$;

drop trigger if exists applications_notify_submitted on public.applications;
create trigger applications_notify_submitted
  after insert on public.applications
  for each row execute function public.notify_application_submitted();

-- -----------------------------------------------------------------------------
-- 6. A document was added to an OPEN case  →  the admins
--
-- NOT the three documents that arrive with an application. Those are the
-- submission, and the notification above already announced it; three more
-- would be three lines saying the same thing.
--
-- HOW THE TWO ARE TOLD APART, exactly: `now()` in PostgreSQL is the
-- TRANSACTION timestamp, not the statement's. A document inserted in the same
-- transaction as its application therefore carries byte-identical `created_at`
-- — the intake RPC writes both — while a document uploaded later cannot. No
-- flag, no window, no guess.
-- -----------------------------------------------------------------------------
create or replace function public.notify_document_uploaded()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_student     record;
  v_application record;
begin
  if new.application_id is null then return new; end if;

  select a.created_at, a.reference into v_application
    from public.applications a where a.id = new.application_id;

  -- Part of the intake itself. Already announced.
  if v_application.created_at = new.created_at then return new; end if;

  select s.full_name, s.agency_id into v_student
    from public.students s where s.id = new.student_id;
  if v_student is null then return new; end if;

  perform public.notify_admins(
    'document_uploaded',
    jsonb_build_object(
      'studentName',  v_student.full_name,
      'reference',    v_application.reference,
      'documentKind', new.kind::text
    ),
    new.student_id,
    new.application_id,
    'document_uploaded:' || new.id::text
  );
  return new;
end;
$$;

drop trigger if exists documents_notify_uploaded on public.documents;
create trigger documents_notify_uploaded
  after insert on public.documents
  for each row execute function public.notify_document_uploaded();

-- -----------------------------------------------------------------------------
-- 7. A document was reviewed  →  the agency that supplied it
--
-- The REJECTION carries its reason, because an agency told only "rejected"
-- uploads the same scan again. A direct student has no agency and therefore no
-- recipient — there is no student portal in this product, and inventing one
-- here would be inventing a login.
-- -----------------------------------------------------------------------------
create or replace function public.notify_document_reviewed()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_student record;
  v_type    public.notification_type;
begin
  -- Only the transition into a settled state. An edit to any other column, or
  -- a re-save of the same status, is not a decision.
  if new.status = old.status or new.status = 'pending' then return new; end if;

  select s.full_name, s.agency_id into v_student
    from public.students s where s.id = new.student_id;
  if v_student is null or v_student.agency_id is null then return new; end if;

  v_type := case when new.status = 'approved'
                 then 'document_approved'::public.notification_type
                 else 'document_rejected'::public.notification_type end;

  perform public.notify_agency(
    v_student.agency_id,
    v_type,
    jsonb_build_object(
      'studentName',  v_student.full_name,
      'documentKind', new.kind::text,
      'reason',       new.rejection_reason
    ),
    new.student_id,
    new.application_id,
    'document_reviewed:' || new.id::text || ':' || new.status::text
  );
  return new;
end;
$$;

drop trigger if exists documents_notify_reviewed on public.documents;
create trigger documents_notify_reviewed
  after update on public.documents
  for each row execute function public.notify_document_reviewed();

-- -----------------------------------------------------------------------------
-- 8. A milestone  →  the agency
--
-- SIX STAGES, not nine. `documents_pending` and `under_review` are the case
-- sitting in the queue it was already in, and `lead` is a case that has not
-- started. Announcing those is how a bell becomes noise. What is announced is
-- what an agency would telephone to ask about: the decision, the letter, the
-- visa, the arrival, and the two ways a case can end.
-- -----------------------------------------------------------------------------
create or replace function public.notify_application_stage()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_student record;
begin
  if new.stage = old.stage then return new; end if;
  if new.stage not in ('admitted', 'letter_issued', 'visa_processing', 'arrived', 'rejected', 'withdrawn') then
    return new;
  end if;

  select s.full_name, s.agency_id into v_student
    from public.students s where s.id = new.student_id;
  if v_student is null or v_student.agency_id is null then return new; end if;

  perform public.notify_agency(
    v_student.agency_id,
    'application_stage_changed',
    jsonb_build_object(
      'studentName', v_student.full_name,
      'reference',   new.reference,
      'stage',       new.stage::text
    ),
    new.student_id,
    new.id,
    'stage:' || new.id::text || ':' || new.stage::text
  );
  return new;
end;
$$;

drop trigger if exists applications_notify_stage on public.applications;
create trigger applications_notify_stage
  after update on public.applications
  for each row execute function public.notify_application_stage();

-- -----------------------------------------------------------------------------
-- 9. The agency's own status  →  its users
--
-- Readable by a suspended agency, by design — see the policy note above. This
-- is the one notification whose recipient may have lost access to everything
-- else in the same instant, and it would be worthless if the row it announces
-- also hid it.
-- -----------------------------------------------------------------------------
create or replace function public.notify_agency_status()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = old.status then return new; end if;

  perform public.notify_agency(
    new.id,
    'agency_status_changed',
    jsonb_build_object('agencyName', new.name, 'status', new.status::text),
    null,
    null,
    'agency_status:' || new.id::text || ':' || new.status::text
  );
  return new;
end;
$$;

drop trigger if exists agencies_notify_status on public.agencies;
create trigger agencies_notify_status
  after update on public.agencies
  for each row execute function public.notify_agency_status();

-- =============================================================================
-- WHAT DELIBERATELY DID NOT CHANGE
-- =============================================================================
--
-- No existing table, policy, function or trigger is altered. `application_events`
-- and `audit_logs` keep their exact meaning and their append-only triggers.
-- Payments notify nobody: they are admin-only by existing business rule, and
-- exposing an amount to an agency because a bell was being built would be a
-- policy decision taken by accident.
--
-- There is no notification for a DIRECT student, because there is no student
-- login to read one. That is a deliberate absence, not an oversight.
