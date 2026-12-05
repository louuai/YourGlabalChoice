-- ============================================================================
--  STUDENT CITY
--
--  WHY THIS COLUMN EXISTS
--
--  The intake asks where the applicant lives. `nationality` answers a
--  different question — which passport they hold — and the two routinely
--  differ: a Moroccan national applying from Dubai needs a visa appointment in
--  Dubai, not in Casablanca. Admissions staff use the city to route the visa
--  and travel steps, so it is a fact the workflow reads rather than a field
--  collected for its own sake.
--
--  WHY ONLY A CITY, AND NOT AN ADDRESS
--
--  Nothing downstream posts anything to the student. The letter is delivered
--  by email or by hand, the documents arrive as uploads, and the university
--  registration happens on arrival. A street address would be personal data
--  the product has no use for, and the rule this codebase follows is that a
--  field nobody reads should not be collected.
--
--  Nullable: every existing row predates it, and there is no honest way to
--  infer where somebody lives.
-- ============================================================================

alter table public.students
  add column if not exists city text
    check (city is null or length(btrim(city)) between 1 and 120);

comment on column public.students.city is
  'City of residence, as stated by the applicant at intake. Distinct from nationality — where they live, not which passport they hold. Used to route visa and travel steps.';
