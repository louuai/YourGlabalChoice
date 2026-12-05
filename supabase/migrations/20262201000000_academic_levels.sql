-- =============================================================================
-- ACADEMIC LEVELS, SPECIALITIES, AND THE TARIFF THAT COMES WITH A LEVEL
-- =============================================================================
--
-- WHAT THE CONTRACT SAYS AND THE SCHEMA COULD NOT
--
-- The YCG enrolment contract names three academic categories and prices each
-- one:
--
--     Bachelor degree             $3,800 / year   + $500 company fee (year 1)
--     Clinical residency degree   $3,000 / year   + $500 company fee (year 1)
--     Master degree               $3,300 / year   + $500 company fee (year 1)
--
-- and it prints "Course of study ____   Speciality ____" as two separate
-- lines. `public.programs` had no way to express any of it: no level, no
-- speciality, one flat `tuition_amount` per row, and no notion of the fee.
-- Everything above was therefore either absent from the product or typed by
-- hand onto paper.
--
-- WHAT THIS MIGRATION DOES NOT DO
--
--   · It invents NO speciality. The contract names the three levels and the
--     three prices; it does not enumerate the specialities offered under them,
--     and neither does anything else in this repository. The column exists so
--     an administrator can enter the real ones; nothing is seeded into it.
--   · It touches NO existing row's tuition. `programs.tuition_amount` keeps
--     whatever it holds, including null.
--   · It touches NO payment account. `payment_accounts.total_due` is a
--     snapshot taken when the account was opened and stays one — editing a
--     tariff here can never move a student's balance. See the note at the end.
--   · It changes NO application, NO letter and NO contract. `program_id` and
--     every downstream read are untouched.
--
-- WHY A TABLE FOR THE TARIFFS RATHER THAN CONSTANTS IN CODE
--
-- Because the client changes prices and must not need a deploy to do it. Three
-- rows, admin-writable, readable by anyone — the public site prints the figure.
-- The enum stays in the database rather than in the table's text column so the
-- three categories cannot drift into four spellings of "Master".

-- -----------------------------------------------------------------------------
-- 1. The three categories
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'academic_level') then
    create type public.academic_level as enum ('bachelor', 'clinical_residency', 'master');
  end if;
end
$$;

comment on type public.academic_level is
  'The three academic categories named in the YCG enrolment contract. Adding a fourth is a contract change, which is why this is an enum and not free text.';

-- -----------------------------------------------------------------------------
-- 2. What a level costs
--
-- ONE ROW PER LEVEL, and no more rows are ever inserted: the primary key IS
-- the enum, so the table cannot hold a category the contract does not name.
--
-- `company_fee` is charged in the first year only. That rule lives with the
-- code that offers the figure, not here — the column states the amount, not
-- the schedule, exactly as `tuition_amount` states a yearly price without
-- claiming when it is due.
-- -----------------------------------------------------------------------------
create table if not exists public.program_levels (
  level            public.academic_level primary key,
  tuition_amount   numeric(12,2) not null check (tuition_amount > 0),
  tuition_currency text not null default 'USD' check (tuition_currency ~ '^[A-Z]{3}$'),
  company_fee      numeric(12,2) not null default 0 check (company_fee >= 0),
  updated_at       timestamptz not null default now()
);

comment on table public.program_levels is
  'Default tariff per academic category, from the enrolment contract. A program may override it; an opened payment account never re-reads it.';
comment on column public.program_levels.company_fee is
  'One-off company fee, charged in the first year only. Offered as a suggestion when an account is opened; never applied retroactively.';

drop trigger if exists program_levels_set_updated_at on public.program_levels;
create trigger program_levels_set_updated_at before update on public.program_levels
  for each row execute function public.set_updated_at();

-- The contract's own figures. `on conflict do nothing`: re-running this
-- migration must never overwrite a price the client has since corrected.
insert into public.program_levels (level, tuition_amount, tuition_currency, company_fee) values
  ('bachelor',           3800.00, 'USD', 500.00),
  ('clinical_residency', 3000.00, 'USD', 500.00),
  ('master',             3300.00, 'USD', 500.00)
on conflict (level) do nothing;

-- -----------------------------------------------------------------------------
-- 3. The program's place in the hierarchy
--
--     academic level  →  course / program  →  speciality (where applicable)
--
-- MODELLED AS COLUMNS, NOT AS TWO MORE TABLES, and the reason is
-- `applications.program_id`. A student applies to exactly one offering. Split
-- across a `courses` and a `specialities` table, an application would need two
-- foreign keys and a constraint to stop them contradicting each other — on a
-- table that already holds every historical case. One row per offering keeps
-- the thing a student selects, and the thing an application points at, the
-- same object.
--
-- `level` IS NULLABLE, deliberately. Rows created before this migration have
-- no level and inventing one would be a guess printed on a receipt. The admin
-- form requires it going forward; existing rows read as "unassigned" until
-- somebody classifies them, and they keep using their own tuition meanwhile.
-- -----------------------------------------------------------------------------
alter table public.programs
  add column if not exists level public.academic_level,
  add column if not exists speciality text
    check (speciality is null or length(btrim(speciality)) between 2 and 120),
  add column if not exists company_fee numeric(12,2)
    check (company_fee is null or company_fee >= 0);

comment on column public.programs.level is
  'Academic category. Null on rows predating the column — nothing guesses one. Drives the default tariff.';
comment on column public.programs.speciality is
  'The contract''s "Speciality" line, where the course has one. Entered by an administrator; no speciality is shipped with the product.';
comment on column public.programs.company_fee is
  'Overrides program_levels.company_fee for this program. Null means inherit.';
comment on column public.programs.tuition_amount is
  'Overrides program_levels.tuition_amount for this program. Null means inherit the level''s tariff — or, on a program with no level, no price on file.';

create index if not exists programs_level_idx on public.programs (level) where level is not null;

-- -----------------------------------------------------------------------------
-- 4. Who may read and write the tariffs
--
-- Readable by everyone, including anonymous visitors: the landing page and
-- /programs print the price, and a program that inherits its tariff has no
-- price of its own to print. Writable by admins only — and there is NO insert
-- and NO delete policy at all, so even an admin cannot add a fourth category
-- or remove one of the three. Changing the categories is a migration, which is
-- the correct amount of friction for a contract term.
-- -----------------------------------------------------------------------------
alter table public.program_levels enable row level security;
alter table public.program_levels force row level security;

drop policy if exists program_levels_select_all on public.program_levels;
create policy program_levels_select_all on public.program_levels
  for select using (true);

drop policy if exists program_levels_update_admin on public.program_levels;
create policy program_levels_update_admin on public.program_levels
  for update using (public.is_admin()) with check (public.is_admin());

grant select on public.program_levels to anon, authenticated;
grant update on public.program_levels to authenticated;

-- -----------------------------------------------------------------------------
-- 5. A withdrawn program stays readable to the agency that used it
--
-- THE HOLE THIS CLOSES. `programs_select_public` is `using (is_active = true)`,
-- so the moment an admin withdraws a program it vanishes for partners —
-- including from the case of a student that agency filed against it last year.
-- The admin keeps seeing it (`programs_select_admin`); the partner's history
-- silently loses the name of the program their own student applied to.
--
-- This adds the narrowest policy that fixes it: a partner may read a program
-- row IF one of their own agency's applications references it. It grants
-- nothing new about the catalogue — they already read that program's name when
-- they filed the case — and it cannot be used to enumerate withdrawn programs,
-- because the subquery is scoped by `current_agency_id()`.
-- -----------------------------------------------------------------------------
drop policy if exists programs_select_referenced_partner on public.programs;
create policy programs_select_referenced_partner on public.programs
  for select to authenticated
  using (
    exists (
      select 1
      from public.applications a
      join public.students s on s.id = a.student_id
      where a.program_id = programs.id
        and s.agency_id is not null
        and s.agency_id = public.current_agency_id()
    )
  );

comment on policy programs_select_referenced_partner on public.programs is
  'History, not catalogue. A partner reads a withdrawn program only through an application their own agency already owns.';

-- =============================================================================
-- WHAT DELIBERATELY DID NOT CHANGE
-- =============================================================================
--
-- `payment_accounts` and `payments` are untouched, and that is the whole point
-- of them being separate from the catalogue: `total_due` was copied onto the
-- account when an admin opened it, and every receipt was printed from figures
-- copied onto the payment row. Editing `program_levels.tuition_amount` here
-- changes what the NEXT account is offered as a suggestion and nothing else.
-- No balance moves, no receipt is rewritten, no historical figure is re-derived.
--
-- `applications`, `admission_letters` and every contract column are untouched.
-- The contract PDF still stamps `programs.name` on the Speciality line and
-- leaves Course of study blank; introducing the speciality column does not
-- change what any already-generated contract says, and re-generating an old
-- contract produces the same page it produced before.
