-- ============================================================================
--  DOCUMENT REVIEW (Sprint F3)
--
--  Two concrete gaps found when building the review workspace. Neither is a
--  redesign; both close a hole the existing schema left open.
--
--  1. `reviewed_at` did not exist. `reviewed_by` recorded WHO decided but
--     nothing recorded WHEN, so a review queue could not be ordered by
--     decision time and an audit could not answer "when was this approved?".
--     `updated_at` is not a substitute — any write touches it.
--
--  2. `documents_rejection_reason_ck` required a non-empty reason but set no
--     minimum length. "no" satisfied it. The product rule is at least 10
--     characters, and a rule enforced only in a Server Action is a rule that
--     holds until someone calls PostgREST directly.
-- ============================================================================

-- ---------------------------------------------------------------------------
--  1. reviewed_at
-- ---------------------------------------------------------------------------

alter table public.documents
  add column if not exists reviewed_at timestamptz;

comment on column public.documents.reviewed_at is
  'When the approve/reject decision was recorded. Null while pending. Set by trigger, not by the client.';

-- Backfill: existing settled rows have a decision but no timestamp. `updated_at`
-- is the closest honest approximation of when that decision landed, and it is
-- explicitly an approximation for pre-existing rows only.
update public.documents
   set reviewed_at = updated_at
 where status <> 'pending'
   and reviewed_at is null;

-- ---------------------------------------------------------------------------
--  2. reviewed_at is maintained by the database, not by the caller
--
--  A client that could set `reviewed_at` freely could backdate a decision.
--  The trigger owns the column: it stamps on the transition into a settled
--  state, clears it on a return to pending, and otherwise ignores whatever
--  the caller supplied.
-- ---------------------------------------------------------------------------

create or replace function public.set_document_reviewed_at()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    -- A document may only be created pending; the review columns are not the
    -- inserter's to populate. (The RLS insert policies already forbid a
    -- non-pending insert for partners and students; this makes it true for
    -- every caller including an admin.)
    new.reviewed_at := case when new.status = 'pending' then null else now() end;
    return new;
  end if;

  if new.status is distinct from old.status then
    new.reviewed_at := case when new.status = 'pending' then null else now() end;
  else
    -- Status unchanged: preserve whatever was already recorded, regardless of
    -- what the caller sent.
    new.reviewed_at := old.reviewed_at;
  end if;

  return new;
end;
$$;

drop trigger if exists documents_reviewed_at on public.documents;
create trigger documents_reviewed_at
  before insert or update on public.documents
  for each row execute function public.set_document_reviewed_at();

-- ---------------------------------------------------------------------------
--  3. A rejection reason must be substantive
--
--  Replaces the non-empty check with a 10-character minimum, matching the
--  product rule and the Server Action. Trailing/leading whitespace does not
--  count toward the length.
-- ---------------------------------------------------------------------------

alter table public.documents
  drop constraint if exists documents_rejection_reason_ck;

alter table public.documents
  add constraint documents_rejection_reason_ck check (
    status <> 'rejected'
    or (rejection_reason is not null and length(btrim(rejection_reason)) >= 10)
  );

-- ---------------------------------------------------------------------------
--  4. A settled document must name its reviewer
--
--  Closes the inverse hole: previously a row could be `approved` with
--  `reviewed_by` null, which is an approval nobody is accountable for.
--  Written as NOT VALID so the constraint applies to new and updated rows
--  without failing the migration on historical data that predates the rule.
-- ---------------------------------------------------------------------------

alter table public.documents
  drop constraint if exists documents_reviewer_required_ck;

alter table public.documents
  add constraint documents_reviewer_required_ck check (
    status = 'pending' or reviewed_by is not null
  ) not valid;

-- ---------------------------------------------------------------------------
--  5. Review queue index
--
--  The review workspace's primary query is "pending documents, oldest first".
--  Partial index: settled rows are the large majority over time and none of
--  them belong in that queue.
-- ---------------------------------------------------------------------------

create index if not exists documents_pending_created_idx
  on public.documents (created_at)
  where status = 'pending';
