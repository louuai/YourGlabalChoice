-- ============================================================================
--  EDUCATION BACKGROUND — AN EXPLICIT APPLICATION DATUM
--
--  WHY THIS COLUMN EXISTS
--
--  Until now the dossier requirement engine inferred whether an applicant was
--  a transfer student from the documents on file: a transcript or a set of
--  university records present meant "transfer", and therefore "a transcript is
--  required".
--
--  That reasoning is circular, and it fails in exactly the case that matters.
--  A transfer student who has NOT yet uploaded their transcript is read as a
--  first-year applicant, so the transcript is never listed as required, so the
--  dossier reports itself complete, so the admission gate opens. The rule
--  meant to protect the decision was satisfied by the absence of the document
--  it was checking for.
--
--  The applicant's academic situation is a fact about the APPLICATION, stated
--  at intake. It is not evidence to be reconstructed from uploads. Once it is
--  recorded, the requirement list is derived from the fact and the uploads are
--  measured against it, which is the direction the dependency belongs in.
--
--  WHY IT IS THE SMALLEST POSSIBLE CHANGE
--
--  One enum, one column, one default. No new table, no join, and no second
--  place holding the same information:
--
--   · The REQUIREMENT LIST stays in application code (features/cases/
--     requirements.ts). It is a business rule that changes when YCG changes
--     what it asks for; putting it in a table would mean a migration per
--     policy change and a join per checklist render.
--   · Only the APPLICANT'S SITUATION lands in the database, because that is a
--     fact about a person rather than a policy.
--
--  DEFAULT 'first_year', NOT NULL
--
--  Every existing row predates the column, and there is no honest way to
--  recover the intended value for them. `first_year` is the conservative
--  choice in one direction and not the other: it under-states requirements for
--  a transfer student rather than demanding documents a first-year applicant
--  was never asked for. Backfilling from uploaded documents was considered and
--  rejected — it would bake the circular inference this migration exists to
--  remove into the data itself.
-- ============================================================================

create type public.education_background as enum (
  'first_year',
  'transfer'
);

alter table public.applications
  add column if not exists education_background public.education_background
    not null default 'first_year';

comment on column public.applications.education_background is
  'The applicant''s academic situation, stated at intake. Decides which documents the dossier requires — see DOSSIER_REQUIREMENTS in features/cases/requirements.ts. Never inferred from uploaded documents: a transfer student who has not yet uploaded a transcript must still be asked for one.';

-- The admission queue reads by background when an admin filters the list, and
-- the column is low-cardinality, so a plain btree index is enough.
create index if not exists applications_education_background_idx
  on public.applications (education_background);
