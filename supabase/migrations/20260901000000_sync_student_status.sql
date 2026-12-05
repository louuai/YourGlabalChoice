-- ============================================================================
--  KEEP students.status IN STEP WITH THE APPLICATION
--
--  THE BUG THIS FIXES
--
--  `students.status` is a DENORMALISATION of `applications.stage`. It exists so
--  the student list can show a stage without joining, and it is indexed for
--  exactly that (`students_status_idx`).
--
--  Nothing kept it in step. The mock repositories update it by hand after
--  every stage change; the Supabase repositories never did. So the students
--  list showed "documents_pending" for a case the applications list showed as
--  "letter_issued" — the same student, two screens, two different answers.
--
--  WHY A TRIGGER AND NOT A LINE OF APPLICATION CODE
--
--  Because the application is not the only writer. A stage can move from the
--  SQL editor, from a future admin tool, or from a repository method somebody
--  adds next month and forgets to pair with the update. A denormalised column
--  maintained by convention drifts the first time a path forgets; one
--  maintained by the database cannot.
--
--  SECURITY DEFINER, and justified: this is an internal consistency mechanism,
--  not a user-facing write. Whoever is allowed to move the application stage
--  must not additionally need UPDATE on students for the denormalisation to
--  hold — otherwise the trigger fails on exactly the callers RLS is protecting
--  the students table from.
-- ============================================================================

create or replace function public.sync_student_status()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Only when the stage actually changed. An UPDATE that touches
  -- `case_stage_override` or a timestamp must not rewrite the student row.
  if tg_op = 'INSERT' or new.stage is distinct from old.stage then
    update public.students
       set status = new.stage
     where id = new.student_id
       and status is distinct from new.stage;
  end if;

  return new;
end;
$$;

comment on function public.sync_student_status() is
  'Mirrors applications.stage onto the denormalised students.status. The column is an index-backed convenience for the student list; this is what makes it trustworthy.';

drop trigger if exists applications_sync_student_status on public.applications;

create trigger applications_sync_student_status
  after insert or update of stage on public.applications
  for each row execute function public.sync_student_status();

-- ---------------------------------------------------------------------------
--  Backfill
--
--  Every row written before this trigger existed may already disagree. This
--  settles them in one statement.
--
--  A student with several applications takes the FURTHEST one along the
--  pipeline, which is what the list is meant to convey: where does this
--  student stand. `application_stage` is an enum, so its declaration order is
--  the pipeline order and `max()` over it is exactly "furthest".
-- ---------------------------------------------------------------------------

update public.students s
   set status = latest.stage
  from (
    select student_id, max(stage) as stage
      from public.applications
     group by student_id
  ) as latest
 where s.id = latest.student_id
   and s.status is distinct from latest.stage;
