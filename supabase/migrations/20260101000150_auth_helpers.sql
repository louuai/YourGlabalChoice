-- =============================================================================
-- 0003 — AUTHORIZATION HELPERS
-- =============================================================================
--
-- The two functions every RLS policy in the system depends on.
--
-- WHY THEY EXIST (read before changing anything below)
-- ----------------------------------------------------
-- Authorization is decided by two facts: what role the caller has, and which
-- agency they belong to. Both live in `public.profiles`.
--
-- That creates a trap. If a policy on `profiles` asks "what is the caller's
-- role?" by selecting from `profiles`, Postgres must evaluate the policy to
-- answer the question the policy is asking — infinite recursion, and the
-- query fails at runtime with `infinite recursion detected in policy`.
--
-- The fix is a SECURITY DEFINER function. It runs as its owner rather than
-- the caller, so it bypasses RLS on the table it reads, answers the question
-- directly, and returns a scalar. Policies then compare against that scalar.
--
-- SECURITY DEFINER is a loaded gun, so each function here:
--   * takes NO arguments — it derives identity from auth.uid() only, and can
--     therefore never be tricked into answering about a different user;
--   * returns a single scalar, never a row or a set;
--   * is STABLE, so Postgres evaluates it once per statement;
--   * has `search_path` pinned, so a caller cannot shadow `public.profiles`
--     with their own table and hijack the answer.
--
-- The last point is the one people forget. Without `SET search_path`, a user
-- who can create a temp table named `profiles` can make the function read
-- their table instead of ours and hand themselves admin.

-- The caller's role, or NULL when unauthenticated.
create or replace function public.current_role_name()
returns public.user_role
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select role from public.profiles where id = auth.uid();
$$;

-- The caller's agency, or NULL. Admins and direct students have none.
create or replace function public.current_agency_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select agency_id from public.profiles where id = auth.uid();
$$;

-- Convenience predicates. These read better inside policies than repeated
-- enum comparisons, and they keep the role names in one place.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- True only for a partner whose agency is currently ACTIVE.
--
-- Suspending an agency must actually cut off access. If this checked the role
-- alone, suspending an agency would change a status column and nothing else —
-- the partner would keep reading their students. Joining to `agencies.status`
-- here means suspension is enforced by every policy that calls it, without
-- any policy having to remember to check.
create or replace function public.is_active_partner()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles p
    join public.agencies a on a.id = p.agency_id
    where p.id = auth.uid()
      and p.role = 'partner'
      and a.status = 'active'
  );
$$;

-- The `students.id` belonging to the calling student, or NULL.
-- Used by student-scoped policies so they never have to join through
-- `students` (which is itself RLS-protected, and would recurse).
create or replace function public.current_student_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select s.id
  from public.students s
  where s.profile_id = auth.uid()
  limit 1;
$$;

comment on function public.current_role_name() is
  'SECURITY DEFINER: breaks RLS recursion on profiles. Takes no arguments, so it can only ever answer about auth.uid().';
comment on function public.is_active_partner() is
  'Partner access requires an ACTIVE agency. Centralising the status check here means suspending an agency revokes access everywhere at once.';
comment on function public.current_student_id() is
  'SECURITY DEFINER: lets student-scoped policies avoid joining through the RLS-protected students table.';
