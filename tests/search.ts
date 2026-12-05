/**
 * LIVE SEARCH — EXECUTABLE PROOF
 * ==============================
 *
 * A search box is a privacy surface. It answers questions nobody was
 * authorised to ask unless somebody makes it refuse, and the refusal has to be
 * INDISTINGUISHABLE from "no match" — an error, a different message, even a
 * different response time tells the person guessing that they guessed right.
 *
 * So the assertions here come in pairs: the admin finds the student, and the
 * partner searching the very same term finds nothing at all.
 *
 * Run:  npx tsx tests/search.ts
 */
import { mockRepositories } from '@/lib/data/mock/repositories';
import {
  MOCK_AGENCIES,
  MOCK_APPLICATIONS,
  MOCK_PASSPORTS,
  MOCK_PROFILES,
  MOCK_STUDENTS,
} from '@/lib/data/mock/fixtures';
import { SEARCH_MIN_LENGTH, SEARCH_RESULT_LIMIT } from '@/features/students/filters';
import type { RepositoryContext } from '@/lib/data/types';

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title: string) {
  console.log(`\n${title}`);
}

const ADMIN = MOCK_PROFILES.find((p) => p.role === 'admin')!;
const AGENCY_A = MOCK_AGENCIES[0]!;
const AGENCY_B = MOCK_AGENCIES[1]!;
const SUSPENDED = MOCK_AGENCIES.find((a) => a.status !== 'active')!;

const admin: RepositoryContext = { role: 'admin', agencyId: null, userId: ADMIN.id };
const partnerA: RepositoryContext = { role: 'partner', agencyId: AGENCY_A.id };
const partnerB: RepositoryContext = { role: 'partner', agencyId: AGENCY_B.id };
const partnerSuspended: RepositoryContext = { role: 'partner', agencyId: SUSPENDED.id };

/** A student belonging to agency A, with a passport and an application. */
const TARGET = MOCK_STUDENTS.find(
  (s) =>
    s.agency_id === AGENCY_A.id &&
    MOCK_PASSPORTS.has(s.id) &&
    MOCK_APPLICATIONS.some((a) => a.student_id === s.id),
)!;
const TARGET_PASSPORT = MOCK_PASSPORTS.get(TARGET.id)!;
const TARGET_REFERENCE = MOCK_APPLICATIONS.find((a) => a.student_id === TARGET.id)!.reference;

/** A student of ANOTHER agency, for every "cannot reach" assertion. */
const OTHER = MOCK_STUDENTS.find((s) => s.agency_id === AGENCY_B.id && MOCK_PASSPORTS.has(s.id))!;
const OTHER_PASSPORT = MOCK_PASSPORTS.get(OTHER.id)!;

const [FIRST_NAME = '', LAST_NAME = ''] = TARGET.full_name.split(' ');

const search = (ctx: RepositoryContext, term: string) =>
  mockRepositories.students.search(ctx, term, SEARCH_RESULT_LIMIT);

const found = (hits: { id: string }[], id: string) => hits.some((hit) => hit.id === id);

async function run() {
  console.log(`Searching for: ${TARGET.full_name} (${TARGET_REFERENCE})`);

  /* ====================================================================== */
  section('1 · What an admin can find, and how');
  /* ====================================================================== */

  check('by first name', found(await search(admin, FIRST_NAME), TARGET.id), FIRST_NAME);
  check('by last name', found(await search(admin, LAST_NAME), TARGET.id), LAST_NAME);
  check('by full name', found(await search(admin, TARGET.full_name), TARGET.id));
  check('by a partial name — two letters is enough',
    found(await search(admin, TARGET.full_name.slice(0, 4)), TARGET.id));

  check('case-insensitively — nobody types capitals into a search box',
    found(await search(admin, TARGET.full_name.toUpperCase()), TARGET.id));
  check('and in the other direction too',
    found(await search(admin, TARGET.full_name.toLowerCase()), TARGET.id));

  check('by a partial email', found(await search(admin, TARGET.email.slice(0, 6)), TARGET.id));
  check('by the application reference — the identifier staff actually quote',
    found(await search(admin, TARGET_REFERENCE), TARGET.id));
  check('by part of the reference',
    found(await search(admin, TARGET_REFERENCE.slice(-6)), TARGET.id));

  check('by passport number', found(await search(admin, TARGET_PASSPORT), TARGET.id),
    TARGET_PASSPORT);
  check('and by a passport number typed as it is printed, with spaces',
    found(await search(admin, `${TARGET_PASSPORT.slice(0, 3)} ${TARGET_PASSPORT.slice(3)}`), TARGET.id));

  check('a term matching nothing returns nothing',
    (await search(admin, 'zzzzqqqqxxxx')).length === 0);

  /* ---------------------------------------------------------------------- */
  section('2 · What a result actually contains');
  /* ---------------------------------------------------------------------- */

  const hit = (await search(admin, TARGET.full_name)).find((h) => h.id === TARGET.id)!;

  check('the name', hit.fullName === TARGET.full_name);
  check('where the case has got to', hit.stage === TARGET.status);
  check('the reference, to recognise it by', hit.applicationReference === TARGET_REFERENCE);
  check('the agency, for an admin', hit.agencyName === AGENCY_A.name, String(hit.agencyName));
  check('and the email, for an admin', hit.email === TARGET.email);

  /**
   * THE PAYLOAD IS A DENYLIST NOBODY HAS TO MAINTAIN: the type has five
   * fields, so a sensitive one cannot be added by accident. This asserts the
   * absence anyway, because a `...student` spread is one careless refactor
   * away and would compile.
   */
  const forbidden = ['passport', 'passport_number', 'passportNumber', 'date_of_birth', 'dateOfBirth', 'phone', 'city'];
  const leaked = forbidden.filter((key) => key in (hit as unknown as Record<string, unknown>));
  check('and NOTHING sensitive — no passport, no date of birth, no phone', leaked.length === 0,
    leaked.join(', '));

  const passportHit = (await search(admin, TARGET_PASSPORT)).find((h) => h.id === TARGET.id)!;
  check('a passport search says WHY it matched', passportHit.matchedOn === 'passport',
    passportHit.matchedOn);
  check('and still never returns the number itself',
    !JSON.stringify(passportHit).includes(TARGET_PASSPORT));

  check('a name search says so too',
    (await search(admin, TARGET.full_name)).find((h) => h.id === TARGET.id)!.matchedOn === 'name');
  check('and a reference search says so',
    (await search(admin, TARGET_REFERENCE)).find((h) => h.id === TARGET.id)!.matchedOn === 'reference');

  /* ---------------------------------------------------------------------- */
  section('3 · A partner searches their own agency, and only that');
  /* ---------------------------------------------------------------------- */

  check('a partner finds their own student by name',
    found(await search(partnerA, TARGET.full_name), TARGET.id));

  check('and gets no email in the dropdown',
    (await search(partnerA, TARGET.full_name)).every((h) => h.email === null));
  check('nor an agency label they already know',
    (await search(partnerA, TARGET.full_name)).every((h) => h.agencyName === null));

  check('ANOTHER agency’s student is not found by name',
    !found(await search(partnerA, OTHER.full_name), OTHER.id), OTHER.full_name);
  check('not by their email',
    !found(await search(partnerA, OTHER.email), OTHER.id));
  check('and not by their exact passport number',
    !found(await search(partnerA, OTHER_PASSPORT), OTHER.id), OTHER_PASSPORT);

  /**
   * THE ONE THAT MATTERS MOST. A partner typing a real passport number and a
   * partner typing gibberish must be unable to tell their results apart —
   * otherwise the search box answers "does this person exist" for anybody
   * patient enough to type.
   */
  const guessedReal = await search(partnerA, OTHER_PASSPORT);
  const guessedNonsense = await search(partnerA, 'ZZ99999999');
  check('a real passport and a made-up one look identical to a partner',
    guessedReal.length === guessedNonsense.length && guessedReal.length === 0);

  check('their OWN student’s passport finds nothing either — the field is admin-only',
    !found(await search(partnerA, TARGET_PASSPORT), TARGET.id));

  check('and partner B cannot reach partner A’s student',
    !found(await search(partnerB, TARGET.full_name), TARGET.id));

  /* ---------------------------------------------------------------------- */
  section('4 · An agency with no access finds nothing');
  /* ---------------------------------------------------------------------- */

  /**
   * The non-active agency has no students of its own in these fixtures, and
   * that is fine — the property under test is not "cannot find its own" but
   * "finds nothing at all". A search that returned another agency's student
   * to an agency with no access would be the worst possible failure, so that
   * is what is asserted.
   */
  check('a non-active agency finds nothing, whatever it searches for',
    (await search(partnerSuspended, TARGET.full_name)).length === 0 &&
      (await search(partnerSuspended, OTHER.full_name)).length === 0 &&
      (await search(partnerSuspended, 'a'.repeat(2))).length === 0);

  const suspendedStudent = MOCK_STUDENTS.find((s) => s.agency_id === SUSPENDED.id);
  if (suspendedStudent) {
    check('including one of its own',
      !found(await search(partnerSuspended, suspendedStudent.full_name), suspendedStudent.id));
  }

  check('a partner with no agency at all finds nothing',
    (await search({ role: 'partner', agencyId: null }, TARGET.full_name)).length === 0);

  /* ---------------------------------------------------------------------- */
  section('5 · Bounds');
  /* ---------------------------------------------------------------------- */

  check(`a term shorter than ${SEARCH_MIN_LENGTH} characters queries nothing`,
    (await search(admin, 'a')).length === 0);
  check('an empty term too', (await search(admin, '   ')).length === 0);

  const wide = await mockRepositories.students.search(admin, 'a', 50);
  check('even a one-character term stays refused at the repository', wide.length === 0);

  const broad = await mockRepositories.students.search(admin, 'e', 50);
  check('and so does the other common letter', broad.length === 0);

  const limited = await mockRepositories.students.search(admin, 'a'.repeat(0) + 'an', 3);
  check('a limit is respected', limited.length <= 3, String(limited.length));

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
