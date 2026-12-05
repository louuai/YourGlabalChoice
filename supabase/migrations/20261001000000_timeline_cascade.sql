-- ============================================================================
--  THE APPEND-ONLY TIMELINE MUST STILL CASCADE
--
--  THE BUG
--
--  `application_events_append_only` fires `before update or delete` and raises
--  `insufficient_privilege` unconditionally. That is deliberate — the timeline
--  is evidence, and the trigger exists as belt-and-braces against a
--  service-role key or a careless future policy.
--
--  But it also fires when the rows are being removed as a CASCADE from a
--  deleted application. So deleting a student raised 42501 from inside the
--  cascade, the whole statement aborted, and the repository — which maps any
--  write error to `forbidden` — told the admin "you do not have the necessary
--  rights". They had every right; the timeline was refusing to be tidied up
--  after its own parent.
--
--  THE FIX, AND WHAT IT PRESERVES
--
--  The guarantee worth keeping is "a timeline row cannot be removed while the
--  application it belongs to still exists". That is the tampering case. Losing
--  the events along with the application is not tampering — it is the same
--  deletion, and the parent is what carried the meaning.
--
--  PostgreSQL deletes the parent row BEFORE cascading to children, so by the
--  time this trigger fires on a cascade the application is already gone. A
--  direct `delete from application_events` finds it still present and is
--  refused, exactly as before.
--
--  UPDATE stays forbidden in every circumstance. An event is never edited.
--
--  `audit_logs` is NOT changed. It has no owning row to cascade from, and it
--  must survive everything — including the deletion of the subject.
-- ============================================================================

create or replace function public.forbid_event_mutation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- An event is never edited, under any circumstance.
  if tg_op = 'UPDATE' then
    raise exception 'application_events is append-only; UPDATE is not permitted'
      using errcode = 'insufficient_privilege';
  end if;

  -- A DELETE is permitted only as a cascade: the owning application must
  -- already be gone. Deleting an event directly, while its application still
  -- exists, is the tampering this trigger was written to stop.
  if exists (select 1 from public.applications where id = old.application_id) then
    raise exception
      'application_events is append-only; delete the application instead'
      using errcode = 'insufficient_privilege';
  end if;

  return old;
end;
$$;

comment on function public.forbid_event_mutation() is
  'Keeps the timeline append-only while allowing it to cascade. UPDATE is always refused; DELETE is refused unless the owning application has already been removed, which is only true inside a cascade.';

drop trigger if exists application_events_append_only on public.application_events;

create trigger application_events_append_only
  before update or delete on public.application_events
  for each row execute function public.forbid_event_mutation();
